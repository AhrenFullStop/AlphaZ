import * as THREE from 'three';
import { ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER } from '../data/classes';
import {
  DALE_VANCE_BARKS,
  GUARD_ALERT_BARKS,
  GUARD_LURE_BARKS,
  GUARD_SUSPICIOUS_BARKS,
  MARA_KESS_BARKS,
  pickRandom,
} from '../data/dialogue';
import { sound } from '../render/audio';
import { EffectsManager, FogOfWarGrid } from '../render/effects';
import {
  DynamicLightingRig,
  type FlashlightConeHandle,
  type SpotlightSource,
} from '../render/lighting';
import {
  createAlphaZMesh,
  createHumanMesh,
  createObstacleMesh,
  createZombieMesh,
  type AnimatedRig,
  type ObstacleMeshHandle,
  type RigAnimState,
} from '../render/models';
import { createBlueprintGridTexture, createWetAsphaltTextures } from '../render/textures';
import type {
  ActiveBark,
  BlueprintOrder,
  GoCode,
  GraphicsQuality,
  GuardDef,
  HordeCounts,
  HumanArchetype,
  InputState,
  LevelDef,
  MissionHUDState,
  MissionPhase,
  ObstacleDef,
  SaveState,
  StagingZoneDef,
  Vec2,
  WeaponId,
  ZombieClass,
} from '../types';
import { CameraRig } from './CameraRig';

export interface MissionResultPayload {
  level: LevelDef;
  deployed: HordeCounts;
  surviving: HordeCounts;
  victory: boolean;
  retreated: boolean;
  durationSec: number;
  humansBitten: number;
  humansShot: number;
  crawlersCreatedFromBlast: number;
  spottedDuringScout: boolean;
  nemesisBitten?: boolean;
  nemesisEscaped?: boolean;
}

export interface LevelSessionCallbacks {
  onHUDUpdate: (hud: MissionHUDState) => void;
  onMissionComplete: (result: MissionResultPayload) => void;
}

interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface ObstacleRuntime {
  def: ObstacleDef;
  handle: ObstacleMeshHandle;
  aabb: AABB;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  isOpen: boolean;
  powered: boolean;
  generatorActive: boolean;
  fuseTimer: number; // >0 when propane valve was kicked/sabotaged
  spotlightCone: FlashlightConeHandle | null;
  sweepAngle: number;
  sweepSpeed: number;
  sweepCenter: number;
  towerDeckY: number;
}

interface HumanEntity {
  id: string;
  def: GuardDef;
  name: string;
  rig: AnimatedRig;
  cone: FlashlightConeHandle;
  pos: THREE.Vector3;
  facingYaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  injured: boolean;
  escaped: boolean;
  inWatchtowerId: string | null;
  patrolIndex: number;
  waitTimer: number;
  state: 'patrol' | 'investigate' | 'combat' | 'injured' | 'escaping' | 'dead';
  investigatePos: THREE.Vector3 | null;
  investigateTimer: number;
  fireCooldown: number;
  attackAnimTimer: number;
  suspicion: number;
  visionRange: number;
  visionHalfAngleRad: number;
  speed: number;
  damage: number;
  fireRange: number;
  fireInterval: number;
  injuredRing: THREE.Mesh | null;
  slowTimer: number;
}

interface ZombieEntity {
  id: string;
  zClass: ZombieClass;
  goCode: GoCode;
  stagingZoneId: string;
  rig: AnimatedRig;
  pos: THREE.Vector3;
  facingYaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  alive: boolean;
  active: boolean;
  orderTarget: THREE.Vector3 | null;
  targetObstacleId: string | null;
  attackCooldown: number;
  attackAnimTimer: number;
  screamCooldown: number;
  frenzyTimer: number;
  aggroHumanId: string | null;
  convertedInRaid: boolean;
}

interface PreviewGhost {
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  startSec: number;
  endSec: number;
  zombieClass: ZombieClass;
  reached: boolean;
}

interface VentFloodlight {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  cone: FlashlightConeHandle;
  active: boolean;
}

const CLASS_HEX: Record<ZombieClass, number> = {
  shambler: 0x4ade80,
  runner: 0xfacc15,
  brute: 0xf97316,
  crawler: 0x38bdf8,
  screamer: 0xc084fc,
};

function zeroHorde(): HordeCounts {
  return { shambler: 0, runner: 0, brute: 0, crawler: 0, screamer: 0 };
}

function cloneHorde(h: HordeCounts): HordeCounts {
  return {
    shambler: Math.max(0, Math.floor(h.shambler || 0)),
    runner: Math.max(0, Math.floor(h.runner || 0)),
    brute: Math.max(0, Math.floor(h.brute || 0)),
    crawler: Math.max(0, Math.floor(h.crawler || 0)),
    screamer: Math.max(0, Math.floor(h.screamer || 0)),
  };
}

function totalHorde(h: HordeCounts): number {
  return h.shambler + h.runner + h.brute + h.crawler + h.screamer;
}

function computeObstacleAABB(def: ObstacleDef): AABB {
  const rot = def.rotY ?? 0;
  const c = Math.abs(Math.cos(rot));
  const s = Math.abs(Math.sin(rot));
  const halfW = (def.w * c + def.d * s) * 0.5;
  const halfD = (def.w * s + def.d * c) * 0.5;
  // Slightly tighter footprint for watchtowers so corner navigation feels smooth
  const shrink = def.kind === 'watchtower' ? 0.82 : 1.0;
  return {
    minX: def.x - halfW * shrink,
    maxX: def.x + halfW * shrink,
    minZ: def.z - halfD * shrink,
    maxZ: def.z + halfD * shrink,
  };
}

function angleLerp(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function segmentIntersectsAABB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: AABB
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-6) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - ax) * invD;
    let t2 = (box.maxX - ax) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - az) * invD;
    let t2 = (box.maxZ - az) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin && tMax >= 0 && tMin <= 1;
}

function resolveCircleAABB(
  pos: THREE.Vector3,
  radius: number,
  box: AABB
): boolean {
  const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return false;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (dx / dist) * push;
    pos.z += (dz / dist) * push;
    return true;
  }

  // Circle center is inside the AABB: push out along nearest edge
  const left = Math.abs(pos.x - box.minX);
  const right = Math.abs(box.maxX - pos.x);
  const top = Math.abs(pos.z - box.minZ);
  const bottom = Math.abs(box.maxZ - pos.z);
  const minEdge = Math.min(left, right, top, bottom);
  if (minEdge === left) pos.x = box.minX - radius;
  else if (minEdge === right) pos.x = box.maxX + radius;
  else if (minEdge === top) pos.z = box.minZ - radius;
  else pos.z = box.maxZ + radius;
  return true;
}

function getArchetypeStats(archetype: HumanArchetype): {
  hp: number;
  speed: number;
  damage: number;
  fireRange: number;
  fireInterval: number;
  defaultName: string;
} {
  switch (archetype) {
    case 'shotgunner':
      return {
        hp: 95,
        speed: 2.0,
        damage: 20,
        fireRange: 8.8,
        fireInterval: 1.45,
        defaultName: 'Shotgunner',
      };
    case 'sniper':
      return {
        hp: 55,
        speed: 1.9,
        damage: 24,
        fireRange: 18.5,
        fireInterval: 1.85,
        defaultName: 'Tower Sniper',
      };
    case 'pyro':
      return {
        hp: 85,
        speed: 2.1,
        damage: 16,
        fireRange: 6.2,
        fireInterval: 0.95,
        defaultName: 'Pyro Tech',
      };
    case 'nemesis_dale':
      return {
        hp: 120,
        speed: 2.4,
        damage: 16,
        fireRange: 10.5,
        fireInterval: 1.15,
        defaultName: 'Dale Vance',
      };
    case 'nemesis_mara':
      return {
        hp: 165,
        speed: 2.6,
        damage: 18,
        fireRange: 12.5,
        fireInterval: 0.95,
        defaultName: 'Lt. Mara Kess',
      };
    case 'guard':
    default:
      return {
        hp: 55,
        speed: 2.25,
        damage: 11,
        fireRange: 10.5,
        fireInterval: 1.05,
        defaultName: 'Watch Guard',
      };
  }
}

export class LevelSession {
  private readonly level: LevelDef;
  private readonly deployedSquad: HordeCounts;
  private readonly save: SaveState;
  private readonly callbacks: LevelSessionCallbacks;

  private readonly scene = new THREE.Scene();
  private readonly cameraRig: CameraRig;
  private readonly lighting: DynamicLightingRig;
  private readonly effects: EffectsManager;
  private fogOfWar: FogOfWarGrid;

  // Groups for clean lifecycle management
  private readonly envGroup = new THREE.Group();
  private readonly obstacleGroup = new THREE.Group();
  private readonly entityGroup = new THREE.Group();
  private readonly markersGroup = new THREE.Group();
  private readonly powerLineGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();

  private blueprintGridMesh: THREE.Mesh | null = null;
  private ventFloodlights: VentFloodlight[] = [];

  // Runtime world collections
  private obstacles: ObstacleRuntime[] = [];
  private humans: HumanEntity[] = [];
  private zombies: ZombieEntity[] = [];
  private orders: BlueprintOrder[] = [];
  private stagedUnassigned: HordeCounts;
  private orderCounter = 1;

  // Alpha Z state
  private alphaRig!: AnimatedRig;
  private readonly alphaPos = new THREE.Vector3();
  private alphaFacingYaw = Math.PI; // facing North (-Z)
  private alphaHp = 100;
  private alphaMaxHp = 100;
  private alphaAttackTimer = 0;
  private alphaShootCooldown = 0;
  private alphaLureCooldown = 0;
  private isCrouching = false;
  private crouchToggleState = false;
  private scanHeld = false;
  private inShadow = true;
  private globalSuspicion = 0;

  // Upgrades & Weapons
  private readonly hasQuietStride: boolean;
  private readonly hasRapidClotting: boolean;
  private readonly hasTacticalOptics: boolean;
  private readonly unlockedWeapons: WeaponId[];
  private equippedWeapon: WeaponId;
  private ammoByWeapon: Record<'pistol' | 'shotgun', number> = { pistol: 8, shotgun: 5 };
  private readonly maxAmmoByWeapon: Record<'pistol' | 'shotgun', number> = { pistol: 8, shotgun: 5 };

  // Active Layer-2 adaptation flags
  private readonly activeCounters: string[];
  private readonly counterAntiBrute: boolean;
  private readonly counterVentLights: boolean;
  private readonly counterEarPro: boolean;
  private readonly counterOverlappingWatch: boolean;
  private readonly counterChokepointShotguns: boolean;

  // Mission state & telemetry
  private phase: MissionPhase = 'scout';
  private baseAlerted = false;
  private spottedDuringScout = false;
  private goAFired = false;
  private goBFired = false;
  private goCinematicLabel = '';
  private missionElapsedSec = 0;
  private animTime = 0;
  private humansTotal = 0;
  private humansBitten = 0;
  private humansShot = 0;
  private crawlersCreatedFromBlast = 0;
  private nemesisBitten = false;
  private nemesisEscaped = false;
  private victoryDelayTimer = -1;
  private completed = false;
  private disposed = false;

  // Dry comedy bark toast
  private activeBark: ActiveBark | null = null;
  private barkCooldown = 0;

  // Blueprint 3s preview simulation
  private previewTimer = 0;
  private previewGhosts: PreviewGhost[] = [];

  // Reusable scratch objects
  private readonly spotlightScratch: SpotlightSource[] = [];
  private readonly focusScratch = new THREE.Vector3();

  constructor(
    level: LevelDef,
    deployedSquad: HordeCounts,
    save: SaveState,
    callbacks: LevelSessionCallbacks
  ) {
    this.level = level;
    this.deployedSquad = cloneHorde(deployedSquad);
    this.save = save;
    this.callbacks = callbacks;
    this.stagedUnassigned = cloneHorde(deployedSquad);

    // Upgrades & weapons
    this.hasQuietStride = save.upgrades.includes('quiet_stride');
    this.hasRapidClotting = save.upgrades.includes('rapid_clotting');
    this.hasTacticalOptics = save.upgrades.includes('tactical_optics');
    this.alphaMaxHp = this.hasRapidClotting ? 135 : 100;
    this.alphaHp = this.alphaMaxHp;

    this.unlockedWeapons =
      save.unlockedWeapons.length > 0 ? [...save.unlockedWeapons] : ['none'];
    this.equippedWeapon = this.unlockedWeapons.includes(save.equippedWeapon)
      ? save.equippedWeapon
      : 'none';

    // Layer-2 "Humans Learn" counters
    this.activeCounters = [...save.adaptation.activeCounters];
    this.counterAntiBrute = this.activeCounters.includes('Anti-Brute Reinforced Braces');
    this.counterVentLights = this.activeCounters.includes('Vent Floodlights');
    this.counterEarPro = this.activeCounters.includes('Headset Ear-Pro');
    this.counterOverlappingWatch = this.activeCounters.includes('Overlapping Watch Patrols');
    this.counterChokepointShotguns = this.activeCounters.includes('Chokepoint Shotgun Teams');

    // Scene groups
    this.scene.add(
      this.envGroup,
      this.obstacleGroup,
      this.entityGroup,
      this.markersGroup,
      this.powerLineGroup,
      this.previewGroup
    );

    const aspect =
      typeof window !== 'undefined' && window.innerHeight > 0
        ? window.innerWidth / window.innerHeight
        : 16 / 9;
    this.cameraRig = new CameraRig(aspect, level.mapWidth, level.mapDepth);
    this.lighting = new DynamicLightingRig(this.scene, save.settings.quality);
    this.effects = new EffectsManager(this.scene);
    this.fogOfWar = new FogOfWarGrid(this.scene, level.mapWidth, level.mapDepth, 1.5);

    this.buildStaticEnvironment();
    this.buildStagingMarkers();
    this.resetWorldEntities(true);

    sound.setEnabled(save.settings.soundEnabled);
    sound.setRainAmbience(true);

    this.emitHUD();
  }

  // =========================================================================
  // Scene & World Construction
  // =========================================================================

  private buildStaticEnvironment(): void {
    const { mapWidth, mapDepth } = this.level;

    // 1. Rain-slick wet asphalt compound ground plane
    const asphalt = createWetAsphaltTextures();
    const mapTex = asphalt.map.clone();
    const roughTex = asphalt.roughnessMap.clone();
    const bumpTex = asphalt.bumpMap.clone();
    const repX = Math.max(2, mapWidth / 14);
    const repZ = Math.max(2, mapDepth / 14);
    mapTex.repeat.set(repX, repZ);
    roughTex.repeat.set(repX, repZ);
    bumpTex.repeat.set(repX, repZ);
    mapTex.needsUpdate = true;
    roughTex.needsUpdate = true;
    bumpTex.needsUpdate = true;

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: mapTex,
      roughnessMap: roughTex,
      bumpMap: bumpTex,
      bumpScale: 0.045,
      roughness: 1.0,
      metalness: 0.14,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(mapWidth + 2, mapDepth + 2), asphaltMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    // 2. Dark outer suburban lawn perimeter so edges never show empty void
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0x0d171c,
      roughness: 0.95,
      metalness: 0.02,
    });
    const lawn = new THREE.Mesh(
      new THREE.PlaneGeometry(mapWidth + 90, mapDepth + 90),
      lawnMat
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.04;
    lawn.receiveShadow = true;
    this.envGroup.add(lawn);

    // Stylized nocturnal perimeter curb & silhouette pine trees framing the block
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.85 });
    const halfW = mapWidth * 0.5 + 0.6;
    const halfD = mapDepth * 0.5 + 0.6;
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(mapWidth + 1.8, 0.22, 0.5), curbMat);
    curbN.position.set(0, 0.11, -halfD);
    const curbS = curbN.clone();
    curbS.position.z = halfD;
    const curbW = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, mapDepth + 1.8), curbMat);
    curbW.position.set(-halfW, 0.11, 0);
    const curbE = curbW.clone();
    curbE.position.x = halfW;
    this.envGroup.add(curbN, curbS, curbW, curbE);

    // Outer nocturnal pine/hedge silhouettes (lightweight low-poly instanced look)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x241c17, roughness: 0.95 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x11241d, roughness: 0.9 });
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.8, 6);
    const coneGeo = new THREE.ConeGeometry(1.5, 4.2, 6);

    const addTree = (tx: number, tz: number, sc: number) => {
      const t = new THREE.Group();
      t.position.set(tx, 0, tz);
      t.scale.setScalar(sc);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.9;
      const crown = new THREE.Mesh(coneGeo, foliageMat);
      crown.position.y = 3.2;
      t.add(trunk, crown);
      this.envGroup.add(t);
    };

    const step = 7.5;
    for (let x = -halfW - 4; x <= halfW + 4; x += step) {
      addTree(x + ((Math.abs(x) * 13) % 3) - 1.5, -halfD - 4.2, 0.9 + ((Math.abs(x) * 7) % 5) * 0.08);
      addTree(x + ((Math.abs(x) * 11) % 3) - 1.5, halfD + 4.8, 0.85 + ((Math.abs(x) * 5) % 4) * 0.08);
    }
    for (let z = -halfD; z <= halfD; z += step) {
      addTree(-halfW - 4.4, z, 0.95 + ((Math.abs(z) * 3) % 4) * 0.08);
      addTree(halfW + 4.4, z, 0.9 + ((Math.abs(z) * 5) % 4) * 0.08);
    }

    // 3. Blueprint tactical grid plane (visible during blueprint & tactical_pause)
    const gridTex = createBlueprintGridTexture().clone();
    gridTex.repeat.set(Math.max(4, mapWidth / 6), Math.max(4, mapDepth / 6));
    gridTex.needsUpdate = true;

    const gridMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.blueprintGridMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(mapWidth + 2, mapDepth + 2),
      gridMat
    );
    this.blueprintGridMesh.rotation.x = -Math.PI / 2;
    this.blueprintGridMesh.position.y = 0.035;
    this.blueprintGridMesh.visible = false;
    this.envGroup.add(this.blueprintGridMesh);
  }

  private buildStagingMarkers(): void {
    const ringGeo = new THREE.RingGeometry(1.15, 1.42, 24);
    const padGeo = new THREE.CircleGeometry(1.15, 24);
    const chevGeo = new THREE.ConeGeometry(0.32, 0.7, 3);

    for (const sz of this.level.stagingZones) {
      const g = new THREE.Group();
      g.position.set(sz.x, 0.05, sz.z);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;

      const padMat = new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;

      const chev = new THREE.Mesh(chevGeo, ringMat);
      chev.rotation.x = Math.PI / 2;
      const yaw = Math.atan2(sz.facingX, sz.facingZ);
      chev.rotation.z = -yaw;
      chev.position.set(sz.facingX * 1.65, 0.06, sz.facingZ * 1.65);

      g.add(ring, pad, chev);
      this.markersGroup.add(g);
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (obj.material instanceof THREE.Material) {
            obj.material.dispose();
          }
        }
      });
    }
  }

  private resetWorldEntities(resetFog: boolean): void {
    this.clearGroup(this.obstacleGroup);
    this.clearGroup(this.entityGroup);
    this.clearGroup(this.powerLineGroup);
    this.clearPreviewGhosts();
    this.effects.clearBlueprintArrows();

    this.obstacles = [];
    this.humans = [];
    this.zombies = [];
    this.ventFloodlights = [];

    // Mission telemetry reset
    this.baseAlerted = false;
    this.spottedDuringScout = false;
    this.goAFired = false;
    this.goBFired = false;
    this.goCinematicLabel = '';
    this.missionElapsedSec = 0;
    this.humansBitten = 0;
    this.humansShot = 0;
    this.crawlersCreatedFromBlast = 0;
    this.nemesisBitten = false;
    this.nemesisEscaped = false;
    this.victoryDelayTimer = -1;
    this.completed = false;
    this.globalSuspicion = 0;
    this.activeBark = null;
    this.barkCooldown = 0;
    this.ammoByWeapon = { ...this.maxAmmoByWeapon };

    // 1. Build obstacles
    for (const def of this.level.obstacles) {
      const handle = createObstacleMesh(def);
      this.obstacleGroup.add(handle.group);

      const baseWoodHp = def.kind === 'wall_wood_weak' ? 105 : def.kind === 'crate' ? 65 : 9999;
      const maxHp =
        def.kind === 'wall_wood_weak' && this.counterAntiBrute
          ? Math.round(baseWoodHp * 1.65)
          : baseWoodHp;

      const towerH = Math.max(3.6, def.h);
      const towerDeckY = towerH * 0.62 + 0.1;

      let spotlightCone: FlashlightConeHandle | null = null;
      // Aim watchtower sweep roughly toward compound center (0, 0, 0)
      const sweepCenter = Math.atan2(-def.x, -def.z);

      if (def.kind === 'watchtower' && handle.spotlightPivot) {
        spotlightCone = this.lighting.createFlashlightCone(14.5, 22, 0xfde047);
        spotlightCone.mesh.position.set(0, 0, Math.max(2.0, def.d) * 0.44 + 0.18);
        spotlightCone.mesh.rotation.x = 0.42; // angle downward onto asphalt
        handle.spotlightPivot.add(spotlightCone.mesh);
        handle.spotlightPivot.rotation.y = sweepCenter;
      }

      this.obstacles.push({
        def,
        handle,
        aabb: computeObstacleAABB(def),
        hp: maxHp,
        maxHp,
        destroyed: false,
        isOpen: def.kind === 'gate' ? !def.locked : false,
        powered: true,
        generatorActive: def.kind === 'generator',
        fuseTimer: 0,
        spotlightCone,
        sweepAngle: sweepCenter,
        sweepSpeed: 0.55 + (this.obstacles.length % 3) * 0.12,
        sweepCenter,
        towerDeckY,
      });
    }

    // Build generator → watchtower power cables (glow during SCAN)
    this.buildGeneratorPowerLines();

    // Layer-2 Counter: 'Vent Floodlights' adds a downward spotlight aimed at the first vent
    if (this.counterVentLights) {
      const ventObs = this.obstacles.find((o) => o.def.kind === 'vent');
      if (ventObs) {
        const lightPos = new THREE.Vector3(ventObs.def.x, 5.2, ventObs.def.z);
        const cone = this.lighting.createFlashlightCone(6.5, 28, 0xfef08a);
        cone.mesh.position.copy(lightPos);
        cone.mesh.rotation.x = Math.PI * 0.5;
        this.obstacleGroup.add(cone.mesh);
        this.ventFloodlights.push({
          pos: lightPos,
          target: new THREE.Vector3(ventObs.def.x, 0, ventObs.def.z),
          cone,
          active: true,
        });
      }
    }

    // 2. Build Alpha Z
    this.alphaRig = createAlphaZMesh();
    this.alphaRig.setWeapon?.(this.equippedWeapon);
    this.alphaPos.set(this.level.playerSpawn.x, 0, this.level.playerSpawn.z);
    this.alphaFacingYaw = Math.PI;
    this.alphaHp = this.alphaMaxHp;
    this.alphaRig.group.position.copy(this.alphaPos);
    this.alphaRig.group.rotation.y = this.alphaFacingYaw;
    this.entityGroup.add(this.alphaRig.group);
    this.cameraRig.snapToPlayer(this.alphaPos, 0);

    // 3. Build Human Defenders (+ Layer-2 dynamic injections!)
    const guardDefs: GuardDef[] = this.level.guards.map((g) => ({ ...g }));

    // Layer-2 Counter: Anti-Brute Reinforced Braces spawns an extra shotgunner on Stronghold 3+
    if (this.counterAntiBrute && this.level.order >= 3) {
      const weakWall = this.obstacles.find((o) => o.def.kind === 'wall_wood_weak');
      if (weakWall) {
        const inwardX = weakWall.def.x + (weakWall.def.x < 0 ? 3.2 : -3.2);
        guardDefs.push({
          id: 'adapt_shotgunner_brace',
          archetype: 'shotgunner',
          name: 'Anti-Brute Shotgunner',
          patrol: [
            { x: inwardX, z: weakWall.def.z - 2.2 },
            { x: inwardX, z: weakWall.def.z + 2.2 },
          ],
          visionRange: 9.5,
          visionHalfAngleDeg: 35,
        });
      }
    }

    // Layer-2 Counter: Chokepoint Shotgun Teams on Stronghold 4+
    if (this.counterChokepointShotguns && this.level.order >= 4) {
      guardDefs.push({
        id: 'adapt_chokepoint_sg',
        archetype: 'shotgunner',
        name: 'Chokepoint Shotgunner',
        patrol: [
          { x: -3.5, z: 3.0 },
          { x: 3.5, z: 3.0 },
        ],
        visionRange: 9.5,
        visionHalfAngleDeg: 36,
      });
    }

    // Layer-2 Returning Nemesis Dale Vance in Civic Emergency HQ if he escaped Pinecrest HOA!
    if (
      this.level.id === 'r2_s6_civic_hq' &&
      this.save.adaptation.daleStatus === 'escaped'
    ) {
      guardDefs.push({
        id: 'civ_nemesis_dale_return',
        archetype: 'nemesis_dale',
        name: 'Dale Vance (Armored)',
        patrol: [
          { x: -6.5, z: 6.5 },
          { x: 6.5, z: 6.5 },
          { x: 6.5, z: 2.0 },
          { x: -6.5, z: 2.0 },
        ],
        alertPatrol: [
          { x: -5.0, z: 8.5 },
          { x: 5.0, z: 8.5 },
        ],
        visionRange: 12.5,
        visionHalfAngleDeg: 35,
      });
    }

    for (const gDef of guardDefs) {
      this.spawnHuman(gDef);
    }
    this.humansTotal = this.humans.length;

    // 4. Fog of War initial reveal around playerSpawn & staging zones
    if (resetFog) {
      if (this.fogOfWar.getScoutedPercent() > 0) {
        this.fogOfWar.dispose();
        this.fogOfWar = new FogOfWarGrid(this.scene, this.level.mapWidth, this.level.mapDepth, 1.5);
      }
      this.fogOfWar.revealCircle(this.level.playerSpawn.x, this.level.playerSpawn.z, 11.5);
      for (const sz of this.level.stagingZones) {
        this.fogOfWar.revealCircle(sz.x, sz.z, 8.5);
      }
    }
    this.fogOfWar.setVisible(false);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;

    // Opening dry-comedy bark
    if (this.level.nemesisId === 'dale') {
      this.triggerBark('DALE VANCE (HOA)', DALE_VANCE_BARKS.intro, 'nemesis', 5.2);
    } else if (this.level.nemesisId === 'mara') {
      this.triggerBark('LT. MARA KESS', MARA_KESS_BARKS.finale, 'nemesis', 5.4);
    } else {
      this.triggerBark('ALPHA Z', this.level.alphaComment, 'alpha', 4.8);
    }
  }

  private buildGeneratorPowerLines(): void {
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.25,
      depthTest: !this.hasTacticalOptics,
    });

    for (const gen of this.obstacles) {
      if (gen.def.kind !== 'generator' || !gen.def.powersIds) continue;
      for (const targetId of gen.def.powersIds) {
        const tower = this.obstacles.find((o) => o.def.id === targetId);
        if (!tower) continue;
        const pts = [
          new THREE.Vector3(gen.def.x, 0.2, gen.def.z),
          new THREE.Vector3((gen.def.x + tower.def.x) * 0.5, 0.12, gen.def.z),
          new THREE.Vector3(tower.def.x, 0.2, tower.def.z),
        ];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, lineMat.clone());
        line.userData = { generatorId: gen.def.id };
        this.powerLineGroup.add(line);
      }
    }
    lineMat.dispose();
  }

  private spawnHuman(def: GuardDef): void {
    const rig = createHumanMesh(def.archetype);
    const stats = getArchetypeStats(def.archetype);
    const startPt = def.patrol[0] ?? { x: 0, z: 0 };

    const visionMult = this.counterOverlappingWatch ? 1.15 : 1.0;
    const visionRange = Math.max(6, (def.visionRange || 10) * visionMult);
    const halfAngleDeg = def.visionHalfAngleDeg || 32;

    const coneColor =
      def.archetype === 'pyro'
        ? 0xf97316
        : def.archetype === 'nemesis_mara'
          ? 0xf59e0b
          : 0xfde047;
    const cone = this.lighting.createFlashlightCone(visionRange, halfAngleDeg, coneColor);
    cone.mesh.position.set(0, 1.25, 0.35);
    cone.mesh.rotation.x = 0.08;
    rig.group.add(cone.mesh);

    let yPos = 0;
    let inTower: string | null = null;
    if (def.watchtowerId) {
      const tower = this.obstacles.find((o) => o.def.id === def.watchtowerId);
      if (tower) {
        yPos = tower.towerDeckY;
        inTower = tower.def.id;
        // Watchtower uses tower's sweeping spotlight cone instead of hand flashlight
        cone.setVisible(false);
      }
    }

    const pos = new THREE.Vector3(startPt.x, yPos, startPt.z);
    let facingYaw = 0;
    if (def.patrol.length > 1) {
      facingYaw = Math.atan2(def.patrol[1].x - startPt.x, def.patrol[1].z - startPt.z);
    } else {
      facingYaw = Math.atan2(-startPt.x, -startPt.z);
    }

    rig.group.position.copy(pos);
    rig.group.rotation.y = facingYaw;
    this.entityGroup.add(rig.group);

    // Extra armored HP for Dale's Civic HQ comeback
    const maxHp =
      def.id === 'civ_nemesis_dale_return' ? 160 : stats.hp;

    this.humans.push({
      id: def.id,
      def,
      name: def.name ?? stats.defaultName,
      rig,
      cone,
      pos,
      facingYaw,
      hp: maxHp,
      maxHp,
      alive: true,
      injured: false,
      escaped: false,
      inWatchtowerId: inTower,
      patrolIndex: def.patrol.length > 1 ? 1 : 0,
      waitTimer: 0,
      state: 'patrol',
      investigatePos: null,
      investigateTimer: 0,
      fireCooldown: 0.4 + Math.random() * 0.4,
      attackAnimTimer: 0,
      suspicion: 0,
      visionRange,
      visionHalfAngleRad: THREE.MathUtils.degToRad(halfAngleDeg),
      speed: stats.speed,
      damage: stats.damage,
      fireRange: stats.fireRange,
      fireInterval: stats.fireInterval,
      injuredRing: null,
      slowTimer: 0,
    });
  }

  private spawnZombieUnit(
    zClass: ZombieClass,
    pos: THREE.Vector3,
    goCode: GoCode,
    stagingZoneId: string,
    target: THREE.Vector3 | null,
    targetObstacleId: string | null,
    active: boolean,
    convertedInRaid = false
  ): ZombieEntity {
    const spec = ZOMBIE_CLASSES[zClass];
    const rig = createZombieMesh(zClass);
    const spawnPos = pos.clone();
    spawnPos.y = 0;

    let facingYaw = Math.PI;
    if (target) {
      facingYaw = Math.atan2(target.x - spawnPos.x, target.z - spawnPos.z);
    }

    rig.group.position.copy(spawnPos);
    rig.group.rotation.y = facingYaw;
    rig.group.visible = active;
    this.entityGroup.add(rig.group);

    const z: ZombieEntity = {
      id: `z_${zClass}_${Math.random().toString(36).slice(2, 8)}`,
      zClass,
      goCode,
      stagingZoneId,
      rig,
      pos: spawnPos,
      facingYaw,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      speed: spec.speed,
      damage: spec.damage,
      alive: true,
      active,
      orderTarget: target ? target.clone() : null,
      targetObstacleId,
      attackCooldown: 0.25,
      attackAnimTimer: 0,
      screamCooldown: zClass === 'screamer' ? 1.5 : 0,
      frenzyTimer: 0,
      aggroHumanId: null,
      convertedInRaid,
    };

    this.zombies.push(z);
    return z;
  }

  // =========================================================================
  // Public Lifecycle & Camera/Graphics Methods
  // =========================================================================

  public resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
  }

  public setQuality(quality: GraphicsQuality): void {
    this.lighting.setQuality(quality);
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    renderer.render(this.scene, this.cameraRig.camera);
  }

  public getPhase(): MissionPhase {
    return this.phase;
  }

  // =========================================================================
  // Blueprint Phase & Tactical Choreographer
  // =========================================================================

  public openBlueprint(): void {
    if (this.phase !== 'scout') return;
    sound.playClick();
    this.phase = 'blueprint';
    this.scanHeld = false;
    this.clearObstacleHighlights();
    this.fogOfWar.setVisible(true);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = true;
    this.markersGroup.visible = true;
    this.cameraRig.setBlueprintCenter(0, 0);
    this.effects.setBlueprintArrows(this.orders, this.level.stagingZones);
    this.emitHUD();
  }

  public returnToScout(): void {
    if (this.phase !== 'blueprint') return;
    sound.playClick();
    this.phase = 'scout';
    this.clearPreviewGhosts();
    this.fogOfWar.setVisible(false);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
    this.effects.clearBlueprintArrows();
    this.emitHUD();
  }

  public handleBlueprintDrag(dx: number, dy: number): void {
    if (this.phase !== 'blueprint') return;
    this.cameraRig.panBlueprint(dx, dy);
  }

  public handleBlueprintZoom(deltaScale: number): void {
    if (this.phase !== 'blueprint') return;
    this.cameraRig.zoomBlueprint(deltaScale);
  }

  public handleBlueprintTap(
    ndcX: number,
    ndcY: number,
    selection: { stagingZoneId: string; zombieClass: ZombieClass; goCode: GoCode }
  ): void {
    if (this.phase !== 'blueprint') return;
    const avail = this.stagedUnassigned[selection.zombieClass];
    if (avail <= 0) return;

    const hit = this.cameraRig.screenToGround(ndcX, ndcY);
    if (!hit) return;

    // Clamp tap neatly inside map bounds
    const halfW = this.level.mapWidth * 0.48;
    const halfD = this.level.mapDepth * 0.48;
    const tx = THREE.MathUtils.clamp(hit.x, -halfW, halfW);
    const tz = THREE.MathUtils.clamp(hit.z, -halfD, halfD);

    // Smart magnetic snap to relevant tactical obstacles for effortless mobile taps
    let targetPos: Vec2 = { x: tx, z: tz };
    let targetObstacleId: string | undefined;

    const snapTarget = this.findSnapObstacle(tx, tz, selection.zombieClass);
    if (snapTarget) {
      targetPos = { x: snapTarget.def.x, z: snapTarget.def.z };
      targetObstacleId = snapTarget.def.id;
    }

    // Merge with existing order if same zone + class + goCode within 2.8m
    const existing = this.orders.find(
      (o) =>
        o.stagingZoneId === selection.stagingZoneId &&
        o.zombieClass === selection.zombieClass &&
        o.goCode === selection.goCode &&
        Math.hypot(o.targetPos.x - targetPos.x, o.targetPos.z - targetPos.z) < 2.8
    );

    if (existing) {
      existing.count += 1;
      existing.targetPos = targetPos;
      existing.targetObstacleId = targetObstacleId ?? existing.targetObstacleId;
    } else {
      this.orders.push({
        id: `ord_${this.orderCounter++}`,
        zombieClass: selection.zombieClass,
        count: 1,
        stagingZoneId: selection.stagingZoneId,
        targetPos,
        targetObstacleId,
        goCode: selection.goCode,
      });
    }

    this.stagedUnassigned[selection.zombieClass] = Math.max(0, avail - 1);
    this.clearPreviewGhosts();
    sound.playClick();
    this.effects.setBlueprintArrows(this.orders, this.level.stagingZones);
    this.emitHUD();
  }

  private findSnapObstacle(x: number, z: number, zClass: ZombieClass): ObstacleRuntime | null {
    let best: ObstacleRuntime | null = null;
    let bestDist = 3.2;

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const relevant =
        (zClass === 'brute' && (obs.def.kind === 'wall_wood_weak' || obs.def.kind === 'crate')) ||
        (zClass === 'crawler' && (obs.def.kind === 'vent' || obs.def.kind === 'gate')) ||
        obs.def.kind === 'gate' ||
        obs.def.kind === 'propane';

      if (!relevant) continue;
      const d = Math.hypot(obs.def.x - x, obs.def.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = obs;
      }
    }
    return best;
  }

  public removeOrder(orderId: string): void {
    const idx = this.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) return;
    const [removed] = this.orders.splice(idx, 1);
    this.stagedUnassigned[removed.zombieClass] += removed.count;
    this.clearPreviewGhosts();
    sound.playClick();
    this.effects.setBlueprintArrows(this.orders, this.level.stagingZones);
    this.emitHUD();
  }

  public autoPlan(): void {
    if (this.phase !== 'blueprint') return;
    const zones = this.level.stagingZones;
    if (zones.length === 0) return;

    this.clearPreviewGhosts();
    this.orders = [];
    this.stagedUnassigned = cloneHorde(this.deployedSquad);

    const closestZoneTo = (x: number, z: number): StagingZoneDef => {
      let best = zones[0];
      let bestDist = Infinity;
      for (const sz of zones) {
        const d = Math.hypot(sz.x - x, sz.z - z);
        if (d < bestDist) {
          bestDist = d;
          best = sz;
        }
      }
      return best;
    };

    const vents = this.obstacles.filter((o) => o.def.kind === 'vent');
    const weakWalls = this.obstacles.filter((o) => o.def.kind === 'wall_wood_weak');
    const gates = this.obstacles.filter((o) => o.def.kind === 'gate');
    const primaryGate = gates[0];

    const pushOrder = (
      zClass: ZombieClass,
      count: number,
      zone: StagingZoneDef,
      targetPos: Vec2,
      goCode: GoCode,
      targetObstacleId?: string
    ) => {
      if (count <= 0) return;
      this.orders.push({
        id: `ord_${this.orderCounter++}`,
        zombieClass: zClass,
        count,
        stagingZoneId: zone.id,
        targetPos,
        targetObstacleId,
        goCode,
      });
      this.stagedUnassigned[zClass] = Math.max(0, this.stagedUnassigned[zClass] - count);
    };

    // 1. Legless Crawlers → vents (to unlatch locked gates!) on START
    if (this.stagedUnassigned.crawler > 0) {
      const targetObs = vents[0] ?? primaryGate;
      const targetPt = targetObs ? { x: targetObs.def.x, z: targetObs.def.z } : { x: -6, z: 0 };
      const zone = closestZoneTo(targetPt.x, targetPt.z);
      pushOrder(
        'crawler',
        this.stagedUnassigned.crawler,
        zone,
        targetPt,
        'start',
        targetObs?.def.id
      );
    }

    // 2. Brutes → weak wooden walls on GO-A (or START if no Crawler/Screamer)
    if (this.stagedUnassigned.brute > 0) {
      const targetObs = weakWalls[0] ?? primaryGate;
      const targetPt = targetObs ? { x: targetObs.def.x, z: targetObs.def.z } : { x: 0, z: 2 };
      const zone = closestZoneTo(targetPt.x, targetPt.z);
      const code: GoCode = this.orders.length > 0 ? 'A' : 'start';
      pushOrder(
        'brute',
        this.stagedUnassigned.brute,
        zone,
        targetPt,
        code,
        targetObs?.def.id
      );
    }

    // 3. Screamers → flanking alley on START to pull flashlight cones away
    if (this.stagedUnassigned.screamer > 0) {
      const flankZone = zones[zones.length - 1] ?? zones[0];
      const flankTarget: Vec2 = {
        x: THREE.MathUtils.clamp(flankZone.x * 0.65, -this.level.mapWidth * 0.34, this.level.mapWidth * 0.34),
        z: 1.5,
      };
      pushOrder('screamer', this.stagedUnassigned.screamer, flankZone, flankTarget, 'start');
    }

    // 4. Runners → fast distraction / flank lane on GO-A
    if (this.stagedUnassigned.runner > 0) {
      const altZone = zones[1] ?? zones[0];
      const runTarget: Vec2 = primaryGate
        ? { x: primaryGate.def.x + (altZone.x > 0 ? 4 : -4), z: primaryGate.def.z - 6 }
        : { x: 0, z: -2 };
      pushOrder('runner', this.stagedUnassigned.runner, altZone, runTarget, 'A');
    }

    // 5. Shamblers → main breach wave (split START + GO-B if >= 3 so both Go-Codes shine!)
    if (this.stagedUnassigned.shambler > 0) {
      const totalS = this.stagedUnassigned.shambler;
      const entryObs = primaryGate ?? weakWalls[0];
      const mainPt: Vec2 = entryObs
        ? { x: entryObs.def.x, z: entryObs.def.z - 2.5 }
        : { x: 0, z: 0 };
      const mainZone = closestZoneTo(mainPt.x, mainPt.z);

      if (totalS >= 3) {
        const wave1 = Math.ceil(totalS * 0.5);
        const wave2 = totalS - wave1;
        const hasStart = this.orders.some((o) => o.goCode === 'start');
        pushOrder('shambler', wave1, mainZone, mainPt, hasStart ? 'A' : 'start', entryObs?.def.id);
        pushOrder('shambler', wave2, mainZone, { x: mainPt.x, z: mainPt.z - 4 }, 'B', entryObs?.def.id);
      } else {
        const hasStart = this.orders.some((o) => o.goCode === 'start');
        pushOrder('shambler', totalS, mainZone, mainPt, hasStart ? 'B' : 'start', entryObs?.def.id);
      }
    }

    sound.playClick();
    this.effects.setBlueprintArrows(this.orders, this.level.stagingZones);
    this.triggerBark(
      'ALPHA Z',
      'Plan locked. Crawlers on vents, Brutes on weak timber, everybody else tries not to walk into a floodlight.',
      'alpha',
      3.8
    );
    this.emitHUD();
  }

  public previewBlueprint(): void {
    if (this.phase !== 'blueprint' || this.orders.length === 0) return;
    this.clearPreviewGhosts();
    sound.playScan();

    const zoneMap = new Map<string, StagingZoneDef>();
    for (const sz of this.level.stagingZones) zoneMap.set(sz.id, sz);

    this.orders.forEach((ord, idx) => {
      const sz = zoneMap.get(ord.stagingZoneId);
      if (!sz) return;
      const start = new THREE.Vector3(sz.x, 0.7, sz.z);
      const end = new THREE.Vector3(ord.targetPos.x, 0.7, ord.targetPos.z);
      const dir = new THREE.Vector3().subVectors(end, start);
      const dist = dir.length();
      if (dist < 0.2) return;

      const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      const arcSign = idx % 2 === 0 ? 1 : -1;
      const arcAmt = Math.min(3.0, dist * 0.18) * arcSign * (0.65 + (idx % 3) * 0.25);
      const mid = new THREE.Vector3()
        .addVectors(start, end)
        .multiplyScalar(0.5)
        .addScaledVector(perp, arcAmt);
      mid.y = 0.9;

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const color = CLASS_HEX[ord.zombieClass];
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const scale = ord.zombieClass === 'brute' ? 0.78 : ord.zombieClass === 'crawler' ? 0.42 : 0.56;
      const geo = new THREE.CylinderGeometry(scale * 0.55, scale * 0.65, scale * 1.6, 10);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start);
      this.previewGroup.add(mesh);

      const startSec = ord.goCode === 'start' ? 0 : ord.goCode === 'A' ? 0.8 : 1.55;
      const endSec = ord.goCode === 'start' ? 1.55 : ord.goCode === 'A' ? 2.3 : 3.0;

      this.previewGhosts.push({
        mesh,
        curve,
        startSec,
        endSec,
        zombieClass: ord.zombieClass,
        reached: false,
      });
    });

    this.previewTimer = 3.1;
  }

  private clearPreviewGhosts(): void {
    this.previewTimer = 0;
    this.previewGhosts = [];
    this.clearGroup(this.previewGroup);
  }

  public executeHeist(): void {
    if (this.phase !== 'blueprint' && this.phase !== 'scout') return;

    this.clearPreviewGhosts();
    this.effects.clearBlueprintArrows();
    this.fogOfWar.setVisible(false);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
    this.markersGroup.visible = false;

    // If player has deployed zombies left unassigned (non-solo), assign them to START at zone 0 so none are lost
    const defaultZone = this.level.stagingZones[0];
    if (defaultZone && totalHorde(this.stagedUnassigned) > 0) {
      for (const cls of ZOMBIE_CLASS_ORDER) {
        const cnt = this.stagedUnassigned[cls];
        if (cnt <= 0) continue;
        const gate = this.obstacles.find((o) => o.def.kind === 'gate');
        this.orders.push({
          id: `ord_auto_${this.orderCounter++}`,
          zombieClass: cls,
          count: cnt,
          stagingZoneId: defaultZone.id,
          targetPos: gate ? { x: gate.def.x, z: gate.def.z } : { x: 0, z: 0 },
          targetObstacleId: gate?.def.id,
          goCode: 'start',
        });
        this.stagedUnassigned[cls] = 0;
      }
    }

    // Spawn all ordered zombies (START active immediately, GO-A / GO-B waiting at staging zones)
    const zoneMap = new Map<string, StagingZoneDef>();
    for (const sz of this.level.stagingZones) zoneMap.set(sz.id, sz);

    let hasGoA = false;
    let hasGoB = false;

    for (const ord of this.orders) {
      const sz = zoneMap.get(ord.stagingZoneId) ?? defaultZone;
      if (!sz) continue;
      if (ord.goCode === 'A') hasGoA = true;
      if (ord.goCode === 'B') hasGoB = true;

      for (let i = 0; i < ord.count; i++) {
        const angle = (i / Math.max(1, ord.count)) * Math.PI * 2;
        const rad = ord.count > 1 ? 0.9 + (i % 2) * 0.45 : 0;
        const spawnPos = new THREE.Vector3(
          sz.x + Math.cos(angle) * rad,
          0,
          sz.z + Math.sin(angle) * rad
        );
        const targetVec = new THREE.Vector3(ord.targetPos.x, 0, ord.targetPos.z);
        this.spawnZombieUnit(
          ord.zombieClass,
          spawnPos,
          ord.goCode,
          ord.stagingZoneId,
          targetVec,
          ord.targetObstacleId ?? null,
          ord.goCode === 'start',
          false
        );
      }
    }

    // If no GO-A / GO-B squads exist, mark those codes as fired so buttons immediately serve as RALLY / CHARGE
    this.goAFired = !hasGoA;
    this.goBFired = !hasGoB;

    this.phase = 'raid';
    sound.playGoCode();

    const isSolo = totalHorde(this.deployedSquad) === 0;
    this.triggerBark(
      'ALPHA Z',
      isSolo
        ? 'Solo entry. Quiet boots, clean bites, zero witnesses.'
        : 'Executing heist. Keep your heads down and follow the arrows.',
      'alpha',
      3.6
    );
    this.emitHUD();
  }

  // =========================================================================
  // Raid Controls: Go-Codes, Half-Crane Cinematic, Tactical Pause, Actions
  // =========================================================================

  public triggerGoA(): void {
    if (this.phase !== 'raid' && this.phase !== 'tactical_pause') return;
    if (!this.goAFired) {
      this.releaseGoCodeSquad('A');
    } else {
      // RALLY: call all active surviving zombies toward Alpha Z
      sound.playClick();
      this.effects.spawnLureRipple(this.alphaPos);
      for (const z of this.zombies) {
        if (!z.alive || !z.active) continue;
        z.orderTarget = this.alphaPos.clone();
        z.aggroHumanId = null;
        z.frenzyTimer = Math.max(z.frenzyTimer, 2.5);
      }
      this.triggerBark('ALPHA Z', 'Rally on me! Regroup before someone walks into a shotgun.', 'alpha', 2.6);
      this.emitHUD();
    }
  }

  public triggerGoB(): void {
    if (this.phase !== 'raid' && this.phase !== 'tactical_pause') return;
    if (!this.goBFired) {
      this.releaseGoCodeSquad('B');
    } else {
      // CHARGE: send all active surviving zombies aggressively at nearest living human
      sound.playGoCode();
      for (const z of this.zombies) {
        if (!z.alive || !z.active) continue;
        const nearest = this.findNearestLivingHuman(z.pos, true);
        if (nearest) {
          z.orderTarget = nearest.pos.clone();
          z.aggroHumanId = nearest.id;
          z.frenzyTimer = Math.max(z.frenzyTimer, 4.0);
        }
      }
      this.triggerBark('ALPHA Z', 'All squads—CHARGE! Collapse the yard!', 'alpha', 2.6);
      this.emitHUD();
    }
  }

  private releaseGoCodeSquad(code: 'A' | 'B'): void {
    if (code === 'A') this.goAFired = true;
    else this.goBFired = true;

    const released: ZombieEntity[] = [];
    for (const z of this.zombies) {
      if (z.alive && !z.active && z.goCode === code) {
        z.active = true;
        z.rig.group.visible = true;
        z.frenzyTimer = 3.0;
        released.push(z);
      }
    }

    sound.playGoCode();

    if (released.length === 0) {
      this.emitHUD();
      return;
    }

    // Choose dramatic focus point (prioritize Brute wall breach or Crawler vent target!)
    const priority =
      released.find((z) => z.zClass === 'brute' || z.zClass === 'crawler') ?? released[0];
    const focus = priority.orderTarget
      ? priority.pos.clone().lerp(priority.orderTarget, 0.6)
      : priority.pos.clone();

    if (!this.save.settings.autoSkipCinematics) {
      this.phase = 'go_cinematic';
      this.goCinematicLabel = code === 'A' ? 'GO-CODE A' : 'GO-CODE B';
      this.cameraRig.triggerGoCinematic(focus, 1.2, () => {
        if (this.phase === 'go_cinematic') {
          this.phase = 'raid';
          this.goCinematicLabel = '';
          this.emitHUD();
        }
      });
    } else if (this.phase === 'tactical_pause') {
      this.phase = 'raid';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
    }

    this.triggerBark(
      'ALPHA Z',
      code === 'A' ? 'GO-CODE A! Breach team moving!' : 'GO-CODE B! Second wave in!',
      'alpha',
      2.8
    );
    this.emitHUD();
  }

  public skipCinematic(): void {
    if (this.phase !== 'go_cinematic') return;
    this.cameraRig.skipGoCinematic();
    this.phase = 'raid';
    this.goCinematicLabel = '';
    this.emitHUD();
  }

  public toggleTacticalPause(): void {
    if (this.phase === 'raid') {
      sound.playClick();
      this.phase = 'tactical_pause';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = true;
      this.emitHUD();
    } else if (this.phase === 'tactical_pause') {
      sound.playClick();
      this.phase = 'raid';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
      this.emitHUD();
    }
  }

  public handleTacticalPauseTap(ndcX: number, ndcY: number): void {
    if (this.phase !== 'tactical_pause') return;
    const hit = this.cameraRig.screenToGround(ndcX, ndcY);
    if (!hit) return;

    const halfW = this.level.mapWidth * 0.48;
    const halfD = this.level.mapDepth * 0.48;
    hit.x = THREE.MathUtils.clamp(hit.x, -halfW, halfW);
    hit.z = THREE.MathUtils.clamp(hit.z, -halfD, halfD);
    hit.y = 0;

    // Check if tapped near a tactical obstacle or human
    const snapObs = this.findSnapObstacle(hit.x, hit.z, 'brute') ?? this.findSnapObstacle(hit.x, hit.z, 'crawler');
    const tapHuman = this.findNearestLivingHuman(hit, false, 3.0);

    let reRouted = 0;
    for (const z of this.zombies) {
      if (!z.alive || !z.active) continue;
      z.orderTarget = hit.clone();
      z.targetObstacleId = snapObs ? snapObs.def.id : null;
      z.aggroHumanId = tapHuman ? tapHuman.id : null;
      reRouted++;
    }

    if (reRouted > 0) {
      sound.playClick();
      this.effects.spawnLureRipple(hit);
    }
  }

  public toggleCrouch(): void {
    this.crouchToggleState = !this.crouchToggleState;
    this.isCrouching = this.crouchToggleState;
    sound.playClick();
    this.emitHUD();
  }

  public setScanHeld(held: boolean): void {
    if (held === this.scanHeld) return;
    this.scanHeld = held;
    if (held) {
      sound.playScan();
    } else {
      this.clearObstacleHighlights();
    }
  }

  public swapWeapon(): void {
    if (this.unlockedWeapons.length <= 1) return;
    const idx = this.unlockedWeapons.indexOf(this.equippedWeapon);
    const next = this.unlockedWeapons[(idx + 1) % this.unlockedWeapons.length];
    this.equippedWeapon = next;
    this.alphaRig.setWeapon?.(next);
    sound.playClick();
    this.emitHUD();
  }

  public actionBite(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid') return;
    if (this.alphaAttackTimer > 0.05) return;

    const target = this.findBiteTarget();
    if (!target) {
      // Check if standing next to a watchtower with a guard up top — shake ladder to pull them down!
      const tower = this.findNearbyOccupiedWatchtower(3.4);
      if (tower) {
        this.dropWatchtowerGuards(tower.def.id, 'Something is shaking the tower ladder! Dropping down!');
        this.alphaAttackTimer = 0.3;
        this.cameraRig.addShake(0.18);
        sound.playWoodSmash();
        return;
      }
      return;
    }

    // Face target cleanly & trigger bite lunge
    this.alphaFacingYaw = Math.atan2(
      target.pos.x - this.alphaPos.x,
      target.pos.z - this.alphaPos.z
    );
    this.alphaAttackTimer = 0.42;
    sound.playBite();
    this.cameraRig.addShake(0.22);

    // Heal Alpha Z +35 HP on successful bite
    this.alphaHp = Math.min(this.alphaMaxHp, this.alphaHp + 35);

    const isBoss =
      target.def.archetype === 'nemesis_dale' || target.def.archetype === 'nemesis_mara';
    const isStealthFlank = target.state !== 'combat' || target.injured;

    if (target.injured) {
      // CRITICAL SIGNATURE MECHANIC: Biting a blast-injured human creates a Legless Crawler!
      this.convertHumanByBite(target, true);
    } else if (!isBoss && (isStealthFlank || target.hp <= 75)) {
      // Instant stealth/flank takedown → converts into allied Shambler
      this.convertHumanByBite(target, false);
    } else {
      // Heavy chunk bite on full-HP Nemesis or armored target
      target.hp -= isBoss ? 68 : 75;
      this.effects.spawnBiteBurst(target.pos, false);
      if (target.hp <= 0) {
        this.convertHumanByBite(target, false);
      } else {
        this.alertHumanToCombat(target, this.alphaPos);
        this.checkDaleEscapeTrigger(target);
      }
    }

    this.emitHUD();
  }

  public actionShoot(): void {
    if (this.phase !== 'raid' && this.phase !== 'scout') return;
    if (this.equippedWeapon === 'none') return;
    if (this.alphaShootCooldown > 0) return;

    const ammo = this.ammoByWeapon[this.equippedWeapon];
    if (ammo <= 0) {
      sound.playClick();
      return;
    }

    this.ammoByWeapon[this.equippedWeapon] = ammo - 1;
    const isShotgun = this.equippedWeapon === 'shotgun';
    this.alphaShootCooldown = isShotgun ? 0.72 : 0.34;
    this.alphaAttackTimer = 0.25;

    const range = isShotgun ? 12.5 : 22.0;
    const muzzleFrom = new THREE.Vector3(
      this.alphaPos.x + Math.sin(this.alphaFacingYaw) * 0.5,
      1.32,
      this.alphaPos.z + Math.cos(this.alphaFacingYaw) * 0.5
    );

    const aimTarget = this.findShootAssistTarget(range);

    let hitPoint: THREE.Vector3;
    if (aimTarget) {
      this.alphaFacingYaw = Math.atan2(
        aimTarget.pos.x - this.alphaPos.x,
        aimTarget.pos.z - this.alphaPos.z
      );
      hitPoint = aimTarget.pos.clone();
      hitPoint.y = aimTarget.kind === 'tower' ? 4.4 : 1.15;
    } else {
      hitPoint = new THREE.Vector3(
        this.alphaPos.x + Math.sin(this.alphaFacingYaw) * range * 0.7,
        1.2,
        this.alphaPos.z + Math.cos(this.alphaFacingYaw) * range * 0.7
      );
    }

    if (isShotgun) {
      sound.playShotgun();
      this.cameraRig.addShake(0.45);
      this.effects.spawnMuzzleFlash(muzzleFrom, hitPoint, true);
      // Shotgun is loud — alerts the entire compound!
      this.triggerCompoundAlert(this.alphaPos, 'Shotgun blast in the yard! All units converge!');
    } else {
      sound.playPistol();
      this.cameraRig.addShake(0.12);
      this.effects.spawnMuzzleFlash(muzzleFrom, hitPoint, false);
    }

    if (aimTarget) {
      if (aimTarget.kind === 'propane' && aimTarget.obstacle) {
        this.detonatePropane(aimTarget.obstacle);
      } else if (aimTarget.kind === 'tower' && aimTarget.obstacle) {
        this.disableWatchtower(aimTarget.obstacle, 'Someone shot out the tower lamp! Coming down!');
      } else if (aimTarget.kind === 'wood' && aimTarget.obstacle && isShotgun) {
        this.damageBreakableObstacle(aimTarget.obstacle, 90);
      } else if (aimTarget.kind === 'human' && aimTarget.human) {
        const h = aimTarget.human;
        const dmg = isShotgun ? 72 : 62;
        if (isShotgun) {
          // Trench Shotgun blasts/cripples defenders!
          if (!h.injured && h.hp - dmg <= 38 && h.def.archetype !== 'nemesis_mara') {
            this.injureHumanFromBlast(h);
          } else {
            this.damageHumanByGunfire(h, dmg);
          }
          // Shotgun splash cripple to any nearby human in cone
          for (const other of this.humans) {
            if (!other.alive || other.id === h.id) continue;
            if (other.pos.distanceTo(h.pos) < 3.4) {
              this.injureHumanFromBlast(other);
            }
          }
        } else {
          // Suppressed pistol: lethal & silent without converting
          this.damageHumanByGunfire(h, dmg);
        }
      }
    }

    this.emitHUD();
  }

  public actionLure(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid') return;
    if (this.alphaLureCooldown > 0) return;
    this.alphaLureCooldown = 1.6;

    const fx = Math.sin(this.alphaFacingYaw);
    const fz = Math.cos(this.alphaFacingYaw);
    const tossPos = new THREE.Vector3(
      THREE.MathUtils.clamp(this.alphaPos.x + fx * 5.8, -this.level.mapWidth * 0.47, this.level.mapWidth * 0.47),
      0,
      THREE.MathUtils.clamp(this.alphaPos.z + fz * 5.8, -this.level.mapDepth * 0.47, this.level.mapDepth * 0.47)
    );

    sound.playLure();
    this.effects.spawnLureRipple(tossPos);

    // Pull closest guard within 13.5m to investigate
    let closest: HumanEntity | null = null;
    let closestDist = 13.5;
    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId || h.state === 'combat' || h.state === 'escaping') {
        continue;
      }
      const d = h.pos.distanceTo(tossPos);
      if (d < closestDist) {
        closestDist = d;
        closest = h;
      }
    }

    if (closest) {
      closest.state = 'investigate';
      closest.investigatePos = tossPos.clone();
      closest.investigateTimer = 5.5;
      this.triggerBark(closest.name.toUpperCase(), pickRandom(GUARD_LURE_BARKS), 'human', 3.2);
    }
  }

  public actionSabotage(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid') return;
    const target = this.findSabotageTarget();
    if (!target) return;

    if (target.def.kind === 'generator' && target.generatorActive) {
      target.generatorActive = false;
      target.handle.setGeneratorActive?.(false);
      sound.playGateUnlock();
      this.effects.spawnLureRipple(new THREE.Vector3(target.def.x, 0.2, target.def.z));

      // Power down all linked watchtowers & pull lookouts down!
      for (const pid of target.def.powersIds ?? []) {
        const tower = this.obstacles.find((o) => o.def.id === pid);
        if (tower) {
          this.disableWatchtower(tower, 'Generator just cut out! Climbing down to reset the breaker!');
        }
      }
      // Also disable Vent Floodlights counter if power cut
      for (const vf of this.ventFloodlights) {
        vf.active = false;
        vf.cone.setVisible(false);
      }

      this.triggerBark('ALPHA Z', 'Generator killed. Floodlights dark.', 'alpha', 2.8);
    } else if (target.def.kind === 'gate' && !target.isOpen) {
      this.openGate(target, 'ALPHA Z', 'Gate latch popped.');
    } else if (target.def.kind === 'propane' && !target.destroyed && target.fuseTimer <= 0) {
      target.fuseTimer = 0.85;
      sound.playClick();
      this.effects.spawnLureRipple(new THREE.Vector3(target.def.x, 0.2, target.def.z));
      this.triggerBark('ALPHA Z', 'Valve cracked—clear the blast radius!', 'alpha', 2.2);
    }

    this.emitHUD();
  }

  public retryFromBlueprint(): void {
    const savedOrders = this.orders.map((o) => ({ ...o, targetPos: { ...o.targetPos } }));
    const savedUnassigned = cloneHorde(this.stagedUnassigned);
    this.resetWorldEntities(false);
    this.orders = savedOrders;
    this.stagedUnassigned = savedUnassigned;
    this.phase = 'scout';
    this.openBlueprint();
  }

  public retryFromScout(): void {
    this.orders = [];
    this.stagedUnassigned = cloneHorde(this.deployedSquad);
    this.resetWorldEntities(true);
    this.phase = 'scout';
    this.emitHUD();
  }

  public retreatToLair(): void {
    if (this.completed) return;
    this.completed = true;
    sound.playDefeat();
    sound.setRainAmbience(false);
    this.callbacks.onMissionComplete(this.buildResultPayload(false, true));
  }

  // =========================================================================
  // Core 60fps Update Loop
  // =========================================================================

  public update(dt: number, input: InputState): void {
    if (this.disposed || this.completed) return;

    const rawDt = Math.min(Math.max(dt, 0.0001), 0.1);
    const timeScale =
      this.phase === 'tactical_pause'
        ? 0.1
        : this.phase === 'blueprint' || this.phase === 'defeat' || this.phase === 'victory'
          ? 0.25
          : 1.0;
    const simDt = rawDt * timeScale;
    this.animTime += simDt;

    if (this.phase === 'raid' || this.phase === 'scout' || this.phase === 'go_cinematic') {
      this.missionElapsedSec += rawDt;
    }

    // Expire bark toast cleanly
    if (this.activeBark && performance.now() >= this.activeBark.expiresAt) {
      this.activeBark = null;
    }
    if (this.barkCooldown > 0) this.barkCooldown = Math.max(0, this.barkCooldown - rawDt);

    // Handle victory beat delay before emitting mission complete
    if (this.victoryDelayTimer > 0) {
      this.victoryDelayTimer -= rawDt;
      if (this.victoryDelayTimer <= 0 && !this.completed) {
        this.completed = true;
        sound.setRainAmbience(false);
        this.callbacks.onMissionComplete(this.buildResultPayload(true, false));
        return;
      }
    }

    // Blueprint keyboard pan + 3s preview simulation
    if (this.phase === 'blueprint') {
      if (Math.abs(input.moveX) > 0.05 || Math.abs(input.moveY) > 0.05) {
        this.cameraRig.panBlueprint(-input.moveX * rawDt * 420, input.moveY * rawDt * 420);
      }
      this.updatePreviewGhosts(rawDt);
    }

    // Camera orbit in 3rd-person modes
    if (this.phase === 'scout' || this.phase === 'raid') {
      if (Math.abs(input.cameraDeltaX) > 0.001 || Math.abs(input.cameraDeltaY) > 0.001) {
        this.cameraRig.applyOrbitDelta(input.cameraDeltaX, input.cameraDeltaY);
      }
    }

    // Update Alpha Z movement, stealth, scan, & shadow regen
    if (this.phase === 'scout' || this.phase === 'raid' || this.phase === 'tactical_pause') {
      this.updateAlphaZ(simDt, input);
    } else {
      const deadOrIdle: RigAnimState = this.alphaHp <= 0 ? 'dead' : 'idle';
      this.alphaRig.update(simDt, 0, deadOrIdle, this.animTime);
    }

    // Update tactical obstacles (watchtower spotlight sweeps, propane fuses)
    this.updateObstacles(simDt);

    // Update Human AI & vision cones
    if (this.phase !== 'defeat' && this.phase !== 'victory') {
      this.updateHumans(simDt);
    } else {
      for (const h of this.humans) {
        h.rig.update(simDt, 0, h.alive ? (h.injured ? 'injured' : 'idle') : 'dead', this.animTime);
      }
    }

    // Update 5-class Horde AI during active raid phases
    if (this.phase === 'raid' || this.phase === 'tactical_pause' || this.phase === 'go_cinematic') {
      this.updateZombies(simDt);
    } else if (this.phase === 'defeat' || this.phase === 'victory') {
      for (const z of this.zombies) {
        if (z.active) {
          z.rig.update(simDt, 0, z.alive ? 'idle' : 'dead', this.animTime);
        }
      }
    }

    // Check victory condition (all humans eliminated or escaped)
    if (
      this.victoryDelayTimer < 0 &&
      (this.phase === 'raid' ||
        this.phase === 'scout' ||
        this.phase === 'tactical_pause' ||
        this.phase === 'go_cinematic')
    ) {
      const remaining = this.countHumansRemaining();
      if (remaining === 0 && this.humansTotal > 0) {
        this.phase = 'victory';
        if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
        this.victoryDelayTimer = 1.15;
        sound.playVictory();
        this.triggerBark('ALPHA Z', 'Compound cleared. Quiet night after all.', 'alpha', 3.5);
      }
    }

    // Update dynamic lighting pool, rain, effects, fog of war, and camera
    this.cameraRig.update(rawDt, this.alphaPos, this.phase);
    this.focusScratch.copy(this.alphaPos);
    this.updateDynamicSpotlights(this.focusScratch);
    this.lighting.update(rawDt, this.focusScratch);
    this.effects.update(simDt);
    this.fogOfWar.update(rawDt);

    this.emitHUD();
  }

  // =========================================================================
  // Alpha Z Movement, Stealth, Scanning & Cover
  // =========================================================================

  private updateAlphaZ(dt: number, input: InputState): void {
    this.alphaAttackTimer = Math.max(0, this.alphaAttackTimer - dt);
    this.alphaShootCooldown = Math.max(0, this.alphaShootCooldown - dt);
    this.alphaLureCooldown = Math.max(0, this.alphaLureCooldown - dt);

    // Sync scan & crouch from input
    if (input.scanHeld !== this.scanHeld) {
      this.setScanHeld(input.scanHeld);
    }
    this.isCrouching = input.crouchHeld || this.crouchToggleState;

    // Camera-relative movement vector
    const yaw = this.cameraRig.getForwardYaw();
    const fwdX = Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = Math.sin(yaw);

    let moveX = rightX * input.moveX + fwdX * input.moveY;
    let moveZ = rightZ * input.moveX + fwdZ * input.moveY;
    const mag = Math.hypot(moveX, moveZ);

    let speed = 0;
    if (mag > 0.05 && this.phase !== 'tactical_pause') {
      const clampedMag = Math.min(1, mag);
      moveX /= mag;
      moveZ /= mag;

      const crouchSpeed = this.hasQuietStride ? 3.55 : 2.85;
      const jogSpeed = 5.45;
      const maxSpeed = this.isCrouching ? crouchSpeed : jogSpeed;
      speed = maxSpeed * clampedMag;

      this.alphaPos.x += moveX * speed * dt;
      this.alphaPos.z += moveZ * speed * dt;

      // Smooth 2-pass AABB collision resolution (Alpha Z can push through hedges when crouching!)
      this.resolveEntityObstacles(this.alphaPos, 0.44, false, this.isCrouching);
      this.clampToMap(this.alphaPos, 0.8);

      const targetYaw = Math.atan2(moveX, moveZ);
      this.alphaFacingYaw = angleLerp(this.alphaFacingYaw, targetYaw, Math.min(1, dt * 13));
    }

    // Update Alpha Z 3D rig
    this.alphaRig.group.position.copy(this.alphaPos);
    this.alphaRig.group.rotation.y = this.alphaFacingYaw;
    const animState: RigAnimState =
      this.alphaHp <= 0
        ? 'dead'
        : this.alphaAttackTimer > 0
          ? 'attack'
          : this.isCrouching
            ? 'crouch'
            : speed > 0.2
              ? 'move'
              : 'idle';
    this.alphaRig.update(dt, speed, animState, this.animTime);

    // Fog of war reveal around Alpha Z (wider when holding [SCAN])
    const revealRadius = this.scanHeld ? (this.hasTacticalOptics ? 22 : 16.5) : 10.5;
    this.fogOfWar.revealCircle(this.alphaPos.x, this.alphaPos.z, revealRadius);

    // Update [SCAN] tactical highlights & power lines
    this.updateScanHighlights();

    // Evaluate whether Alpha Z is illuminated or safely in shadow
    this.inShadow = this.computeAlphaInShadow();

    // Passive regeneration in shadow (boosted by Rapid Clotting upgrade)
    if (this.inShadow && this.alphaHp > 0 && this.alphaHp < this.alphaMaxHp) {
      const regenRate = this.hasRapidClotting ? 6.5 : 2.8;
      this.alphaHp = Math.min(this.alphaMaxHp, this.alphaHp + regenRate * dt);
    }
  }

  private updateScanHighlights(): void {
    const scanRange = this.hasTacticalOptics ? 28 : 19;

    // Power line visibility glow
    for (const child of this.powerLineGroup.children) {
      if (child instanceof THREE.Line && child.material instanceof THREE.LineBasicMaterial) {
        const genId = child.userData.generatorId as string | undefined;
        const gen = this.obstacles.find((o) => o.def.id === genId);
        const active = gen ? gen.generatorActive : false;
        child.material.opacity = this.scanHeld ? (active ? 0.92 : 0.2) : 0.08;
        child.material.color.setHex(active ? 0x38bdf8 : 0x64748b);
      }
    }

    if (!this.scanHeld) return;

    for (const obs of this.obstacles) {
      if (obs.destroyed) {
        obs.handle.setHighlighted(null);
        continue;
      }
      const d = Math.hypot(obs.def.x - this.alphaPos.x, obs.def.z - this.alphaPos.z);
      if (d > scanRange) {
        obs.handle.setHighlighted(null);
        continue;
      }
      if (obs.def.kind === 'wall_wood_weak') obs.handle.setHighlighted(0xf97316);
      else if (obs.def.kind === 'vent' || (obs.def.kind === 'gate' && !obs.isOpen)) {
        obs.handle.setHighlighted(0x38bdf8);
      } else if (obs.def.kind === 'generator' && obs.generatorActive) {
        obs.handle.setHighlighted(0xfacc15);
      } else if (obs.def.kind === 'propane') {
        obs.handle.setHighlighted(0xef4444);
      } else if (obs.def.kind === 'watchtower' && obs.powered) {
        obs.handle.setHighlighted(0xfde047);
      }
    }

    for (const h of this.humans) {
      if (!h.alive) {
        h.rig.setHighlighted?.(null);
        continue;
      }
      const d = h.pos.distanceTo(this.alphaPos);
      if (d <= scanRange) {
        h.rig.setHighlighted?.(h.injured ? 0x38bdf8 : h.state === 'combat' ? 0xef4444 : 0xfacc15);
      } else {
        h.rig.setHighlighted?.(null);
      }
    }
  }

  private clearObstacleHighlights(): void {
    for (const obs of this.obstacles) obs.handle.setHighlighted(null);
    for (const h of this.humans) h.rig.setHighlighted?.(null);
  }

  private computeAlphaInShadow(): boolean {
    // Exposed if inside any active Vent Floodlight pool
    for (const vf of this.ventFloodlights) {
      if (vf.active && Math.hypot(this.alphaPos.x - vf.target.x, this.alphaPos.z - vf.target.z) < 3.4) {
        return false;
      }
    }

    // Exposed if inside any powered Watchtower sweeping spotlight pool
    for (const obs of this.obstacles) {
      if (obs.def.kind !== 'watchtower' || !obs.powered) continue;
      const beamX = obs.def.x + Math.sin(obs.sweepAngle) * 8.2;
      const beamZ = obs.def.z + Math.cos(obs.sweepAngle) * 8.2;
      if (Math.hypot(this.alphaPos.x - beamX, this.alphaPos.z - beamZ) < 3.6) {
        return false;
      }
    }

    // Exposed if inside an active upright guard's flashlight cone with clear LOS
    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId) continue;
      if (this.canHumanSeePoint(h, this.alphaPos, this.isCrouching)) {
        return false;
      }
    }

    return true;
  }

  // =========================================================================
  // Obstacles (Watchtowers, Propane Fuses)
  // =========================================================================

  private updateObstacles(dt: number): void {
    for (const obs of this.obstacles) {
      if (obs.def.kind === 'watchtower' && obs.powered && obs.handle.spotlightPivot) {
        obs.sweepAngle =
          obs.sweepCenter + Math.sin(this.animTime * obs.sweepSpeed) * 0.92;
        obs.handle.spotlightPivot.rotation.y = obs.sweepAngle;
      }

      if (obs.def.kind === 'propane' && !obs.destroyed && obs.fuseTimer > 0) {
        obs.fuseTimer -= dt;
        if (obs.fuseTimer <= 0) {
          this.detonatePropane(obs);
        }
      }
    }
  }

  private detonatePropane(obs: ObstacleRuntime): void {
    if (obs.destroyed) return;
    obs.destroyed = true;
    obs.fuseTimer = 0;
    obs.handle.setDestroyed?.();

    const origin = new THREE.Vector3(obs.def.x, 0.6, obs.def.z);
    this.effects.spawnExplosion(origin);
    sound.playExplosion();
    this.cameraRig.addShake(0.7);

    // Blast-injure humans within 7.2m so Alpha Z can bite them into Legless Crawlers!
    let injuredCount = 0;
    for (const h of this.humans) {
      if (!h.alive) continue;
      const dist = Math.hypot(h.pos.x - origin.x, h.pos.z - origin.z);
      if (dist <= 7.2) {
        if (h.inWatchtowerId) {
          this.dropHumanFromWatchtower(h);
        }
        if (dist <= 2.2 && h.injured) {
          this.killHumanNoConvert(h);
        } else {
          this.injureHumanFromBlast(h);
          injuredCount++;
        }
      }
    }

    // Also shatter any adjacent weak wood wall or crate within 4.5m
    for (const other of this.obstacles) {
      if (other.destroyed || other === obs) continue;
      if (other.def.kind === 'wall_wood_weak' || other.def.kind === 'crate') {
        const d = Math.hypot(other.def.x - origin.x, other.def.z - origin.z);
        if (d < 4.8) {
          this.damageBreakableObstacle(other, 999);
        }
      }
    }

    // Light splash damage to Alpha Z if standing too close
    const alphaDist = Math.hypot(this.alphaPos.x - origin.x, this.alphaPos.z - origin.z);
    if (alphaDist < 3.6) {
      this.damageAlphaZ(22);
    }

    this.triggerCompoundAlert(
      origin,
      injuredCount > 0
        ? 'Propane tank blew! My legs—someone grab a medic!'
        : 'Propane blast inside the perimeter! All stations alert!'
    );
  }

  private disableWatchtower(tower: ObstacleRuntime, barkText: string): void {
    if (!tower.powered) return;
    tower.powered = false;
    tower.spotlightCone?.setVisible(false);
    this.effects.spawnWoodShatter(new THREE.Vector3(tower.def.x, tower.towerDeckY, tower.def.z));
    this.dropWatchtowerGuards(tower.def.id, barkText);
  }

  private dropWatchtowerGuards(towerId: string, barkText: string): void {
    let droppedAny = false;
    for (const h of this.humans) {
      if (h.alive && h.inWatchtowerId === towerId) {
        this.dropHumanFromWatchtower(h);
        droppedAny = true;
      }
    }
    if (droppedAny) {
      this.triggerBark('WATCHTOWER', barkText, 'human', 3.4);
    }
  }

  private dropHumanFromWatchtower(h: HumanEntity): void {
    const tower = this.obstacles.find((o) => o.def.id === h.inWatchtowerId);
    h.inWatchtowerId = null;
    h.pos.y = 0;
    if (tower) {
      // Step just outside tower toward compound center
      const dirX = Math.sign(-tower.def.x) || 1;
      const dirZ = Math.sign(-tower.def.z) || 1;
      h.pos.x = tower.def.x + dirX * (tower.def.w * 0.5 + 1.1);
      h.pos.z = tower.def.z + dirZ * (tower.def.d * 0.5 + 1.1);
      this.resolveEntityObstacles(h.pos, 0.42, false, false);
    }
    h.cone.setVisible(!h.injured && h.alive);
    h.rig.group.position.copy(h.pos);
    h.state = 'investigate';
    h.investigatePos = h.pos.clone();
    h.investigateTimer = 4.0;
  }

  private openGate(gate: ObstacleRuntime, speaker: string, barkText: string): void {
    if (gate.isOpen) return;
    gate.isOpen = true;
    gate.handle.setGateOpen?.(true);
    sound.playGateUnlock();
    this.effects.spawnBiteBurst(new THREE.Vector3(gate.def.x, 0.4, gate.def.z), true);
    this.triggerBark(speaker, barkText, 'alpha', 3.0);
  }

  private damageBreakableObstacle(obs: ObstacleRuntime, dmg: number): void {
    if (obs.destroyed) return;
    obs.hp -= dmg;
    const pos = new THREE.Vector3(obs.def.x, 1.0, obs.def.z);
    this.effects.spawnWoodShatter(pos);
    sound.playWoodSmash();
    this.cameraRig.addShake(0.24);

    if (obs.hp <= 0) {
      obs.destroyed = true;
      obs.handle.setDestroyed?.();
      this.cameraRig.addShake(0.38);
      if (obs.def.kind === 'wall_wood_weak') {
        this.triggerBark('ALPHA Z', 'Wall down! Pour through the breach!', 'alpha', 2.8);
      }
    }
  }

  // =========================================================================
  // Human Defender AI, Stealth Detection & Combat
  // =========================================================================

  private updateHumans(dt: number): void {
    let maxSuspicion = 0;
    let groundAliveCount = 0;
    for (const h of this.humans) {
      if (h.alive && !h.inWatchtowerId) groundAliveCount++;
    }

    for (const h of this.humans) {
      if (!h.alive) {
        h.rig.update(dt, 0, 'dead', this.animTime);
        continue;
      }

      h.fireCooldown = Math.max(0, h.fireCooldown - dt);
      h.attackAnimTimer = Math.max(0, h.attackAnimTimer - dt);
      h.slowTimer = Math.max(0, h.slowTimer - dt);

      // Pulse blast-injured ring so player unmistakably spots Crawler-conversion targets
      if (h.injured) {
        if (h.injuredRing) {
          const p = 1 + Math.sin(this.animTime * 6.0) * 0.14;
          h.injuredRing.scale.setScalar(p);
          h.injuredRing.position.set(h.pos.x, 0.08, h.pos.z);
        }
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;
        h.rig.update(dt, 0, 'injured', this.animTime);
        continue;
      }

      // Watchtower guard behavior
      if (h.inWatchtowerId) {
        const tower = this.obstacles.find((o) => o.def.id === h.inWatchtowerId);
        // Auto climb down if all ground guards are down or zombies/Alpha press the tower base during raid
        const nearTower =
          (this.phase === 'raid' &&
            (Math.hypot(this.alphaPos.x - h.pos.x, this.alphaPos.z - h.pos.z) < 3.4 ||
              this.zombies.some(
                (z) => z.alive && z.active && Math.hypot(z.pos.x - h.pos.x, z.pos.z - h.pos.z) < 3.2
              ))) ||
          groundAliveCount === 0;

        if (!tower || !tower.powered || nearTower) {
          this.dropHumanFromWatchtower(h);
          continue;
        }

        h.facingYaw = tower.sweepAngle;
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;

        // Check if Alpha Z or an active zombie steps into the watchtower spotlight beam
        const beamX = tower.def.x + Math.sin(tower.sweepAngle) * 8.2;
        const beamZ = tower.def.z + Math.cos(tower.sweepAngle) * 8.2;
        const alphaInBeam = Math.hypot(this.alphaPos.x - beamX, this.alphaPos.z - beamZ) < 3.5;

        if (alphaInBeam) {
          h.suspicion = Math.min(1, h.suspicion + dt * (this.isCrouching ? 0.9 : 1.5));
          maxSuspicion = Math.max(maxSuspicion, h.suspicion);
          if (h.suspicion >= 1) {
            this.onAlphaSpottedByHuman(h);
          }
        } else {
          h.suspicion = Math.max(0, h.suspicion - dt * 0.65);
        }

        // Fire at active zombies or spotted Alpha Z in range
        if (this.phase === 'raid' || this.baseAlerted) {
          const target = this.pickHumanCombatTarget(h, h.fireRange);
          if (target) {
            h.facingYaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z);
            tower.handle.spotlightPivot && (tower.handle.spotlightPivot.rotation.y = h.facingYaw);
            if (h.fireCooldown <= 0) {
              this.fireHumanWeapon(h, target);
            }
          }
        }

        h.rig.update(dt, 0, h.attackAnimTimer > 0 ? 'attack' : 'idle', this.animTime);
        continue;
      }

      // Nemesis Dale Vance escape behavior in Pinecrest HOA
      if (h.state === 'escaping') {
        const escapeTarget = new THREE.Vector3(0, 0, -this.level.mapDepth * 0.45);
        const speed = this.moveEntityToward(h.pos, escapeTarget, h.speed * 1.45, dt, false, false);
        h.facingYaw = angleLerp(
          h.facingYaw,
          Math.atan2(escapeTarget.x - h.pos.x, escapeTarget.z - h.pos.z),
          Math.min(1, dt * 10)
        );
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;
        h.rig.update(dt, speed, 'move', this.animTime);

        if (h.pos.distanceTo(escapeTarget) < 2.6) {
          h.alive = false;
          h.escaped = true;
          this.nemesisEscaped = true;
          h.rig.group.visible = false;
          h.cone.setVisible(false);
          this.triggerBark(
            'ALPHA Z',
            'Dale just jumped his own lawn ornament and ran for Civic HQ. We will see him again.',
            'alpha',
            4.2
          );
        }
        continue;
      }

      // Check sightline to Alpha Z
      const seesAlpha = this.canHumanSeePoint(h, this.alphaPos, this.isCrouching);
      const distToAlpha = h.pos.distanceTo(this.alphaPos);
      // Close footstep awareness (reduced by Quiet Stride)
      const hearRadius = this.isCrouching ? (this.hasQuietStride ? 1.1 : 1.7) : this.hasQuietStride ? 2.5 : 3.8;
      const hearsAlpha = distToAlpha < hearRadius;

      if (seesAlpha || hearsAlpha) {
        const distFactor = THREE.MathUtils.clamp(1.25 - distToAlpha / h.visionRange, 0.35, 1.35);
        const crouchMult = this.isCrouching ? 0.62 : 1.15;
        const rate = (this.phase === 'raid' ? 1.85 : 1.15) * distFactor * crouchMult;
        h.suspicion = Math.min(1, h.suspicion + dt * rate);

        if (h.suspicion >= 0.38 && h.state === 'patrol') {
          h.state = 'investigate';
          h.investigatePos = this.alphaPos.clone();
          h.investigateTimer = 4.5;
          this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_SUSPICIOUS_BARKS), 'human', 3.0);
        }
        if (h.suspicion >= 1.0) {
          this.onAlphaSpottedByHuman(h);
        }
      } else {
        h.suspicion = Math.max(0, h.suspicion - dt * 0.42);
      }
      maxSuspicion = Math.max(maxSuspicion, h.suspicion);

      // Check if an active horde zombie is visible or close
      const visibleZombie = this.findVisibleZombieForHuman(h);
      if (visibleZombie) {
        h.state = 'combat';
        h.cone.setAlert(true);
        h.rig.setFlashlightColor?.(0xef4444, 3.2);
      }

      let moveSpeed = 0;
      const slowMult = h.slowTimer > 0 ? 0.55 : 1.0;

      if (h.state === 'combat') {
        h.cone.setAlert(true);
        const target = this.pickHumanCombatTarget(h, h.fireRange + 4.5);

        if (target) {
          const dist = h.pos.distanceTo(target.pos);
          const toTargetYaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z);
          h.facingYaw = angleLerp(h.facingYaw, toTargetYaw, Math.min(1, dt * 11));

          const idealDist = h.def.archetype === 'shotgunner' ? 4.8 : h.def.archetype === 'pyro' ? 4.0 : 6.8;
          if (dist > h.fireRange * 0.9 || !this.hasClearLOS(h.pos, target.pos, false)) {
            moveSpeed = this.moveEntityToward(h.pos, target.pos, h.speed * 1.28 * slowMult, dt, false, false);
          } else if (dist < idealDist * 0.52) {
            // Backpedal slightly while firing
            const away = new THREE.Vector3(
              h.pos.x - Math.sin(toTargetYaw) * 3,
              0,
              h.pos.z - Math.cos(toTargetYaw) * 3
            );
            moveSpeed = this.moveEntityToward(h.pos, away, h.speed * 0.72 * slowMult, dt, false, false);
          }

          if (dist <= h.fireRange && h.fireCooldown <= 0 && this.hasClearLOS(h.pos, target.pos, false)) {
            this.fireHumanWeapon(h, target);
          }
        } else {
          // Lost target — investigate last known position or resume patrol
          h.state = 'investigate';
          h.investigatePos = h.investigatePos ?? this.alphaPos.clone();
          h.investigateTimer = 3.5;
        }
      } else if (h.state === 'investigate' && h.investigatePos) {
        h.cone.setAlert(h.suspicion >= 0.5);
        const dist = h.pos.distanceTo(h.investigatePos);
        if (dist > 1.2) {
          moveSpeed = this.moveEntityToward(
            h.pos,
            h.investigatePos,
            h.speed * 1.08 * slowMult,
            dt,
            false,
            false
          );
          const yawTo = Math.atan2(h.investigatePos.x - h.pos.x, h.investigatePos.z - h.pos.z);
          h.facingYaw = angleLerp(h.facingYaw, yawTo, Math.min(1, dt * 8));
        } else {
          // Look around briefly before returning to patrol
          h.facingYaw += Math.sin(this.animTime * 2.4) * dt * 1.2;
          h.investigateTimer -= dt;
          if (h.investigateTimer <= 0) {
            h.state = 'patrol';
            h.investigatePos = null;
            h.cone.setAlert(false);
            h.rig.setFlashlightColor?.(0xfde047, 2.8);
          }
        }
      } else {
        // Standard or Alert Patrol (Layer-1 Adaptation!)
        h.cone.setAlert(this.baseAlerted);
        const route =
          this.baseAlerted && h.def.alertPatrol && h.def.alertPatrol.length > 0
            ? h.def.alertPatrol
            : h.def.patrol;

        if (route.length > 1) {
          const wp = route[h.patrolIndex % route.length];
          const wpVec = new THREE.Vector3(wp.x, 0, wp.z);
          const dist = h.pos.distanceTo(wpVec);
          if (dist < 0.75) {
            h.waitTimer += dt;
            if (h.waitTimer > 1.1) {
              h.waitTimer = 0;
              h.patrolIndex = (h.patrolIndex + 1) % route.length;
            }
          } else {
            const patrolSpeed = h.speed * (this.baseAlerted ? 1.12 : 0.92) * slowMult;
            moveSpeed = this.moveEntityToward(h.pos, wpVec, patrolSpeed, dt, false, false);
            const yawTo = Math.atan2(wpVec.x - h.pos.x, wpVec.z - h.pos.z);
            h.facingYaw = angleLerp(h.facingYaw, yawTo, Math.min(1, dt * 7));
          }
        } else {
          // Stationary lookout scanning gently
          h.facingYaw += Math.sin(this.animTime * 1.1 + h.pos.x) * dt * 0.5;
        }
      }

      h.rig.group.position.copy(h.pos);
      h.rig.group.rotation.y = h.facingYaw;
      const anim: RigAnimState =
        h.attackAnimTimer > 0 ? 'attack' : moveSpeed > 0.15 ? 'move' : 'idle';
      h.rig.update(dt, moveSpeed, anim, this.animTime);
    }

    this.globalSuspicion = maxSuspicion;
  }

  private onAlphaSpottedByHuman(h: HumanEntity): void {
    const wasAlreadyCombat = h.state === 'combat';
    this.alertHumanToCombat(h, this.alphaPos);

    if (this.phase === 'scout' && !this.spottedDuringScout) {
      this.spottedDuringScout = true;
      this.baseAlerted = true;
      sound.playAlert();
      this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_ALERT_BARKS), 'alert', 4.0);
    } else if (!wasAlreadyCombat) {
      this.baseAlerted = true;
      sound.playAlert();
      if (h.def.id === 'civ_nemesis_dale_return') {
        this.triggerBark('DALE VANCE', DALE_VANCE_BARKS.returnFinale, 'nemesis', 4.6);
      } else if (h.def.archetype === 'nemesis_dale') {
        this.triggerBark('DALE VANCE', DALE_VANCE_BARKS.alerted, 'nemesis', 4.2);
      } else if (h.def.archetype === 'nemesis_mara') {
        this.triggerBark('LT. MARA KESS', MARA_KESS_BARKS.alerted, 'nemesis', 4.2);
      } else {
        this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_ALERT_BARKS), 'alert', 3.4);
      }
    }

    // Nearby guards within 11m also hear the shout
    for (const ally of this.humans) {
      if (!ally.alive || ally.injured || ally.id === h.id) continue;
      if (ally.pos.distanceTo(h.pos) < 11.5 && ally.state !== 'combat') {
        ally.state = 'investigate';
        ally.investigatePos = this.alphaPos.clone();
        ally.investigateTimer = 5.0;
      }
    }
  }

  private alertHumanToCombat(h: HumanEntity, threatPos: THREE.Vector3): void {
    h.state = 'combat';
    h.suspicion = 1;
    h.investigatePos = threatPos.clone();
    h.cone.setAlert(true);
    h.rig.setFlashlightColor?.(0xef4444, 3.2);
  }

  private triggerCompoundAlert(origin: THREE.Vector3, barkText: string): void {
    this.baseAlerted = true;
    sound.playAlert();
    this.triggerBark('WATCH RADIO', barkText, 'alert', 3.8);
    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId || h.state === 'escaping') continue;
      if (h.pos.distanceTo(origin) < 18) {
        h.state = 'investigate';
        h.investigatePos = origin.clone();
        h.investigateTimer = 6.5;
      }
    }
  }

  private pickHumanCombatTarget(
    h: HumanEntity,
    maxDist: number
  ): { kind: 'alpha' | 'zombie'; pos: THREE.Vector3; zombie?: ZombieEntity } | null {
    let best: { kind: 'alpha' | 'zombie'; pos: THREE.Vector3; zombie?: ZombieEntity } | null = null;
    let bestScore = Infinity;

    // Prioritize nearby active zombies (meat shields / runners draw fire off Alpha Z!)
    for (const z of this.zombies) {
      if (!z.alive || !z.active) continue;
      const d = h.pos.distanceTo(z.pos);
      if (d > maxDist) continue;
      // Crawlers are lower priority until closer unless in floodlight
      const crawlerBias = z.zClass === 'crawler' && d > 5.5 ? 4.0 : 0;
      const score = d + crawlerBias;
      if (score < bestScore) {
        bestScore = score;
        best = { kind: 'zombie', pos: z.pos, zombie: z };
      }
    }

    // Consider Alpha Z if spotted or close
    const alphaDist = h.pos.distanceTo(this.alphaPos);
    if (
      alphaDist <= maxDist &&
      (h.suspicion >= 0.7 || this.canHumanSeePoint(h, this.alphaPos, this.isCrouching))
    ) {
      // Slight preference to shoot nearest zombie tank if one is closer
      const alphaScore = alphaDist + 1.1;
      if (alphaScore < bestScore) {
        best = { kind: 'alpha', pos: this.alphaPos };
      }
    }

    return best;
  }

  private fireHumanWeapon(
    h: HumanEntity,
    target: { kind: 'alpha' | 'zombie'; pos: THREE.Vector3; zombie?: ZombieEntity }
  ): void {
    h.fireCooldown = h.fireInterval;
    h.attackAnimTimer = 0.25;

    const from = new THREE.Vector3(h.pos.x, h.pos.y + 1.32, h.pos.z);
    const to = new THREE.Vector3(target.pos.x, 1.0, target.pos.z);
    const isLoud = h.def.archetype === 'shotgunner' || h.def.archetype === 'pyro';
    this.effects.spawnMuzzleFlash(from, to, isLoud);

    if (h.def.archetype === 'shotgunner') {
      sound.playShotgun();
    } else {
      sound.playPistol();
    }

    if (target.kind === 'alpha') {
      this.damageAlphaZ(h.damage);
    } else if (target.zombie) {
      const z = target.zombie;
      z.hp -= h.damage;
      // Runner quirk: charges headlong at the very first human who shoots it!
      if (z.zClass === 'runner') {
        z.aggroHumanId = h.id;
        z.frenzyTimer = 4.0;
      }
      if (z.hp <= 0) {
        z.alive = false;
        z.hp = 0;
      }
    }
  }

  private damageAlphaZ(amount: number): void {
    if (this.phase === 'defeat' || this.phase === 'victory') return;
    this.alphaHp = Math.max(0, this.alphaHp - amount);
    this.cameraRig.addShake(0.28);

    if (this.alphaHp <= 0) {
      this.phase = 'defeat';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
      sound.playDefeat();
      this.triggerBark('ALPHA Z', 'Took one too many rounds... pulling back to the storm drain.', 'alert', 4.0);
    }
  }

  private injureHumanFromBlast(h: HumanEntity): void {
    if (!h.alive) return;
    h.injured = true;
    h.state = 'injured';
    h.hp = Math.min(h.hp, 24);
    h.cone.setVisible(false);
    h.rig.setFlashlightColor?.(0x38bdf8, 0.4);

    if (!h.injuredRing) {
      const ringGeo = new THREE.RingGeometry(0.55, 0.78, 20);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(h.pos.x, 0.08, h.pos.z);
      this.entityGroup.add(mesh);
      h.injuredRing = mesh;
    }
  }

  private convertHumanByBite(h: HumanEntity, asLeglessCrawler: boolean): void {
    if (!h.alive) return;
    h.alive = false;
    h.hp = 0;
    h.state = 'dead';
    h.cone.setVisible(false);
    h.rig.group.visible = false;
    if (h.injuredRing) {
      h.injuredRing.visible = false;
    }

    this.humansBitten += 1;
    if (asLeglessCrawler) {
      this.crawlersCreatedFromBlast += 1;
    }

    if (h.def.archetype === 'nemesis_dale' || h.def.archetype === 'nemesis_mara') {
      this.nemesisBitten = true;
    }

    this.effects.spawnBiteBurst(h.pos, asLeglessCrawler);

    // Spawn the newly turned zombie immediately to join the fight!
    const spawnedClass: ZombieClass = asLeglessCrawler ? 'crawler' : 'shambler';
    const nextTarget = this.findNearestLivingHuman(h.pos, true);
    this.spawnZombieUnit(
      spawnedClass,
      h.pos.clone(),
      'start',
      this.level.stagingZones[0]?.id ?? '',
      nextTarget ? nextTarget.pos.clone() : null,
      null,
      true,
      true
    );

    if (asLeglessCrawler) {
      this.triggerBark(
        'ALPHA Z',
        'Blast took their legs—new Legless Crawler ready for vent duty.',
        'alpha',
        3.4
      );
    } else if (h.def.archetype === 'nemesis_dale') {
      this.triggerBark('ALPHA Z', 'HOA fine waived, Dale. Welcome to the committee.', 'alpha', 3.8);
    } else if (h.def.archetype === 'nemesis_mara') {
      this.triggerBark('ALPHA Z', 'Containment officially terminated, Lieutenant.', 'alpha', 3.8);
    }
  }

  private damageHumanByGunfire(h: HumanEntity, dmg: number): void {
    if (!h.alive) return;
    h.hp -= dmg;
    if (h.hp <= 0) {
      this.humansShot += 1;
      this.killHumanNoConvert(h);
    } else {
      this.alertHumanToCombat(h, this.alphaPos);
      this.checkDaleEscapeTrigger(h);
    }
  }

  private killHumanNoConvert(h: HumanEntity): void {
    if (!h.alive) return;
    h.alive = false;
    h.hp = 0;
    h.state = 'dead';
    h.cone.setVisible(false);
    if (h.injuredRing) h.injuredRing.visible = false;
  }

  private checkDaleEscapeTrigger(h: HumanEntity): void {
    if (
      this.level.id === 'r1_s3_pinecrest_hoa' &&
      h.def.archetype === 'nemesis_dale' &&
      h.alive &&
      !h.injured &&
      h.state !== 'escaping' &&
      h.hp <= h.maxHp * 0.45
    ) {
      h.state = 'escaping';
      this.triggerBark('DALE VANCE', DALE_VANCE_BARKS.escaping, 'nemesis', 4.5);
    }
  }

  // =========================================================================
  // 5-Class Horde AI
  // =========================================================================

  private updateZombies(dt: number): void {
    for (const z of this.zombies) {
      if (!z.active) continue;

      if (!z.alive) {
        z.rig.update(dt, 0, 'dead', this.animTime);
        continue;
      }

      z.attackCooldown = Math.max(0, z.attackCooldown - dt);
      z.attackAnimTimer = Math.max(0, z.attackAnimTimer - dt);
      z.frenzyTimer = Math.max(0, z.frenzyTimer - dt);
      if (z.zClass === 'screamer') {
        z.screamCooldown = Math.max(0, z.screamCooldown - dt);
      }

      const isCrawler = z.zClass === 'crawler';
      const speedMult = z.frenzyTimer > 0 ? 1.26 : 1.0;

      // 1. Legless Crawler special: unlatch linked gate when passing through a vent or reaching a locked gate!
      if (isCrawler) {
        for (const obs of this.obstacles) {
          if (obs.def.kind === 'vent') {
            const dVent = Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z);
            if (dVent < 2.2) {
              // Unlock any gate linked to this vent!
              for (const gate of this.obstacles) {
                if (
                  gate.def.kind === 'gate' &&
                  !gate.isOpen &&
                  gate.def.linkedVentId === obs.def.id
                ) {
                  this.openGate(
                    gate,
                    'ALPHA Z',
                    'Crawler slipped the vent and popped the security gate!'
                  );
                }
              }
            }
          } else if (obs.def.kind === 'gate' && !obs.isOpen) {
            const dGate = Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z);
            if (dGate < 2.4) {
              this.openGate(obs, 'ALPHA Z', 'Crawler unlatched the gate from inside!');
            }
          }
        }
      }

      // 2. Screamer special: sonic wail pulls guards & frenzies nearby zombies!
      if (z.zClass === 'screamer' && z.screamCooldown <= 0) {
        const atTarget = !z.orderTarget || z.pos.distanceTo(z.orderTarget) < 2.6;
        const nearHuman = this.findNearestLivingHuman(z.pos, false, 15);
        if (atTarget || nearHuman) {
          this.triggerScreamerWail(z);
        }
      }

      // 3. Brute special: smash nearby weak wooden walls or crates!
      if (z.zClass === 'brute') {
        const breakable = this.findBruteBreakableTarget(z);
        if (breakable) {
          const bPos = new THREE.Vector3(breakable.def.x, 0, breakable.def.z);
          const dist = Math.hypot(bPos.x - z.pos.x, bPos.z - z.pos.z);
          const reach = Math.max(breakable.def.w, breakable.def.d) * 0.5 + 1.35;
          if (dist <= reach) {
            z.facingYaw = angleLerp(
              z.facingYaw,
              Math.atan2(bPos.x - z.pos.x, bPos.z - z.pos.z),
              Math.min(1, dt * 10)
            );
            if (z.attackCooldown <= 0) {
              z.attackCooldown = 0.85;
              z.attackAnimTimer = 0.45;
              this.damageBreakableObstacle(breakable, z.damage * 1.45);
            }
            z.rig.group.position.copy(z.pos);
            z.rig.group.rotation.y = z.facingYaw;
            z.rig.update(dt, 0, 'attack', this.animTime);
            continue;
          }
        }
      }

      // 4. Target Selection: aggro human → nearby human → Blueprint orderTarget → nearest human
      let targetHuman: HumanEntity | null = null;
      if (z.aggroHumanId) {
        const found = this.humans.find((h) => h.id === z.aggroHumanId && h.alive && !h.inWatchtowerId);
        if (found) targetHuman = found;
        else z.aggroHumanId = null;
      }

      // If close to a living ground human, engage them (unless Crawler heading specifically to a locked vent/gate)
      const headingToLockedVent =
        isCrawler &&
        z.targetObstacleId &&
        this.obstacles.some(
          (o) =>
            o.def.id === z.targetObstacleId &&
            (o.def.kind === 'vent' || (o.def.kind === 'gate' && !o.isOpen))
        );

      if (!targetHuman && !headingToLockedVent) {
        const engageRadius = z.orderTarget ? 5.2 : 999;
        targetHuman = this.findNearestLivingHuman(z.pos, true, engageRadius);
      }

      // Clear orderTarget once reached
      if (z.orderTarget && z.pos.distanceTo(z.orderTarget) < 1.55) {
        z.orderTarget = null;
        z.targetObstacleId = null;
      }

      let moveSpeed = 0;

      if (targetHuman) {
        const dist = z.pos.distanceTo(targetHuman.pos);
        const meleeReach = z.zClass === 'brute' ? 1.85 : 1.45;

        if (dist <= meleeReach) {
          z.facingYaw = angleLerp(
            z.facingYaw,
            Math.atan2(targetHuman.pos.x - z.pos.x, targetHuman.pos.z - z.pos.z),
            Math.min(1, dt * 12)
          );
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.zClass === 'runner' ? 0.65 : z.zClass === 'brute' ? 1.05 : 0.85;
            z.attackAnimTimer = 0.35;
            this.zombieAttackHuman(z, targetHuman);
          }
        } else {
          const waypoint = this.chooseNavigationPoint(z.pos, targetHuman.pos, isCrawler);
          moveSpeed = this.moveEntityToward(z.pos, waypoint, z.speed * speedMult, dt, isCrawler, false);
          z.facingYaw = angleLerp(
            z.facingYaw,
            Math.atan2(waypoint.x - z.pos.x, waypoint.z - z.pos.z),
            Math.min(1, dt * 10)
          );
        }
      } else if (z.orderTarget) {
        const waypoint = this.chooseNavigationPoint(z.pos, z.orderTarget, isCrawler);
        moveSpeed = this.moveEntityToward(z.pos, waypoint, z.speed * speedMult, dt, isCrawler, false);
        z.facingYaw = angleLerp(
          z.facingYaw,
          Math.atan2(waypoint.x - z.pos.x, waypoint.z - z.pos.z),
          Math.min(1, dt * 10)
        );
      } else {
        // Fallback: seek any living human on the map
        const fallbackHuman = this.findNearestLivingHuman(z.pos, true);
        if (fallbackHuman) {
          const waypoint = this.chooseNavigationPoint(z.pos, fallbackHuman.pos, isCrawler);
          moveSpeed = this.moveEntityToward(z.pos, waypoint, z.speed * speedMult, dt, isCrawler, false);
          z.facingYaw = angleLerp(
            z.facingYaw,
            Math.atan2(waypoint.x - z.pos.x, waypoint.z - z.pos.z),
            Math.min(1, dt * 10)
          );
        }
      }

      // Soft separation between allied zombies so squads fan out naturally
      this.applyZombieSeparation(z, dt);

      z.rig.group.position.copy(z.pos);
      z.rig.group.rotation.y = z.facingYaw;
      const anim: RigAnimState =
        z.attackAnimTimer > 0 ? 'attack' : moveSpeed > 0.12 ? 'move' : 'idle';
      z.rig.update(dt, moveSpeed, anim, this.animTime);
    }
  }

  private triggerScreamerWail(z: ZombieEntity): void {
    z.screamCooldown = 5.4;
    z.attackAnimTimer = 0.85;
    sound.playScream();
    this.effects.spawnSonicRing(z.pos);

    // Layer-2 Counter: Headset Ear-Pro cuts Screamer lure radius by 35%
    const lureRadius = this.counterEarPro ? 16.5 * 0.65 : 16.5;

    let luredGuard: HumanEntity | null = null;
    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId || h.state === 'escaping') continue;
      if (h.pos.distanceTo(z.pos) <= lureRadius) {
        h.state = 'investigate';
        h.investigatePos = z.pos.clone();
        h.investigateTimer = 5.5;
        luredGuard = h;
      }
    }

    // Whip nearby undead into a frenzy!
    for (const ally of this.zombies) {
      if (!ally.alive || !ally.active || ally.id === z.id) continue;
      if (ally.pos.distanceTo(z.pos) <= 10.5) {
        ally.frenzyTimer = Math.max(ally.frenzyTimer, 3.2);
      }
    }

    if (luredGuard) {
      this.triggerBark(
        luredGuard.name.toUpperCase(),
        this.counterEarPro
          ? 'Ear-pro is muffling it, but something is shrieking down the alley!'
          : pickRandom(GUARD_LURE_BARKS),
        'human',
        3.0
      );
    }
  }

  private findBruteBreakableTarget(z: ZombieEntity): ObstacleRuntime | null {
    if (z.targetObstacleId) {
      const assigned = this.obstacles.find(
        (o) =>
          o.def.id === z.targetObstacleId &&
          !o.destroyed &&
          (o.def.kind === 'wall_wood_weak' || o.def.kind === 'crate')
      );
      if (assigned) return assigned;
    }

    let best: ObstacleRuntime | null = null;
    let bestDist = 4.2;
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      if (obs.def.kind !== 'wall_wood_weak' && obs.def.kind !== 'crate') continue;
      const d = Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = obs;
      }
    }
    return best;
  }

  private zombieAttackHuman(z: ZombieEntity, h: HumanEntity): void {
    if (!h.alive) return;
    if (z.zClass === 'crawler') {
      // Legless Crawler hamstrings guards!
      h.slowTimer = 3.0;
    }

    h.hp -= z.damage;
    sound.playBite();

    if (h.hp <= 0) {
      this.convertHumanByBite(h, h.injured);
    } else {
      this.alertHumanToCombat(h, z.pos);
      this.checkDaleEscapeTrigger(h);
    }
  }

  private applyZombieSeparation(z: ZombieEntity, dt: number): void {
    let pushX = 0;
    let pushZ = 0;
    const minDist = z.zClass === 'brute' ? 1.15 : 0.85;
    for (const other of this.zombies) {
      if (!other.alive || !other.active || other.id === z.id) continue;
      const dx = z.pos.x - other.pos.x;
      const dz = z.pos.z - other.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 1e-5 && dSq < minDist * minDist) {
        const d = Math.sqrt(dSq);
        const f = (minDist - d) / minDist;
        pushX += (dx / d) * f;
        pushZ += (dz / d) * f;
      }
    }
    if (pushX !== 0 || pushZ !== 0) {
      z.pos.x += pushX * dt * 2.2;
      z.pos.z += pushZ * dt * 2.2;
      this.resolveEntityObstacles(z.pos, z.zClass === 'brute' ? 0.56 : 0.4, z.zClass === 'crawler', false);
      this.clampToMap(z.pos, 0.8);
    }
  }

  // =========================================================================
  // Navigation, Steering, Collision & Sightline Helpers
  // =========================================================================

  /**
   * If direct path to destination is blocked by a perimeter barrier, guide entity cleanly
   * toward the nearest open gate or breached wood wall (or vent for Crawler).
   */
  private chooseNavigationPoint(
    from: THREE.Vector3,
    goal: THREE.Vector3,
    isCrawler: boolean
  ): THREE.Vector3 {
    if (!this.isSegmentBlockedForMovement(from.x, from.z, goal.x, goal.z, isCrawler)) {
      return goal;
    }

    // Look for an open gate or destroyed weak wall that makes progress toward goal
    let bestPortal: THREE.Vector3 | null = null;
    let bestCost = Infinity;

    for (const obs of this.obstacles) {
      const isPassableBreach =
        (obs.def.kind === 'gate' && obs.isOpen) ||
        (obs.def.kind === 'wall_wood_weak' && obs.destroyed) ||
        (isCrawler && obs.def.kind === 'vent');

      if (!isPassableBreach) continue;
      const dFrom = Math.hypot(obs.def.x - from.x, obs.def.z - from.z);
      if (dFrom < 1.2) continue; // Already at this portal
      const dGoal = Math.hypot(obs.def.x - goal.x, obs.def.z - goal.z);
      const cost = dFrom + dGoal;
      if (cost < bestCost) {
        bestCost = cost;
        bestPortal = new THREE.Vector3(obs.def.x, 0, obs.def.z);
      }
    }

    return bestPortal ?? goal;
  }

  private moveEntityToward(
    pos: THREE.Vector3,
    target: THREE.Vector3,
    speed: number,
    dt: number,
    isCrawler: boolean,
    isCrouchingAlpha: boolean
  ): number {
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05 || speed <= 0) return 0;

    const baseAngle = Math.atan2(dx, dz);
    let chosenAngle = baseAngle;

    // Multi-feeler obstacle avoidance so guards & zombies glide smoothly around corners/vehicles
    const probeDist = Math.min(1.65, dist);
    const feelerOffsets = [0, 0.58, -0.58, 1.15, -1.15, 1.65, -1.65];
    for (const off of feelerOffsets) {
      const ang = baseAngle + off;
      const px = pos.x + Math.sin(ang) * probeDist;
      const pz = pos.z + Math.cos(ang) * probeDist;
      if (!this.isPointBlockedForMovement(px, pz, 0.36, isCrawler, isCrouchingAlpha)) {
        chosenAngle = ang;
        break;
      }
    }

    const stepDist = Math.min(dist, speed * dt);
    const prevX = pos.x;
    const prevZ = pos.z;
    pos.x += Math.sin(chosenAngle) * stepDist;
    pos.z += Math.cos(chosenAngle) * stepDist;

    this.resolveEntityObstacles(pos, 0.42, isCrawler, isCrouchingAlpha);
    this.clampToMap(pos, 0.8);

    const moved = Math.hypot(pos.x - prevX, pos.z - prevZ);
    return dt > 0 ? moved / dt : 0;
  }

  private isObstacleBlockingMovement(
    obs: ObstacleRuntime,
    isCrawler: boolean,
    isCrouchingAlpha: boolean
  ): boolean {
    if (obs.destroyed) return false;
    if (obs.def.kind === 'gate' && obs.isOpen) return false;
    // CRITICAL: Legless Crawlers slip right through vents & chain-link fence gaps!
    if (isCrawler && (obs.def.kind === 'vent' || obs.def.kind === 'fence_chainlink' || obs.def.kind === 'hedge')) {
      return false;
    }
    // Solo Ghost crouching Alpha Z can push quietly through suburban hedges (hedge gaps in levels.ts!)
    if (isCrouchingAlpha && obs.def.kind === 'hedge') {
      return false;
    }
    return true;
  }

  private resolveEntityObstacles(
    pos: THREE.Vector3,
    radius: number,
    isCrawler: boolean,
    isCrouchingAlpha: boolean
  ): void {
    // 2 passes guarantee clean corner sliding when touching two adjacent walls
    for (let pass = 0; pass < 2; pass++) {
      for (const obs of this.obstacles) {
        if (!this.isObstacleBlockingMovement(obs, isCrawler, isCrouchingAlpha)) continue;
        resolveCircleAABB(pos, radius, obs.aabb);
      }
    }
  }

  private isPointBlockedForMovement(
    x: number,
    z: number,
    radius: number,
    isCrawler: boolean,
    isCrouchingAlpha: boolean
  ): boolean {
    for (const obs of this.obstacles) {
      if (!this.isObstacleBlockingMovement(obs, isCrawler, isCrouchingAlpha)) continue;
      const b = obs.aabb;
      if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) {
        return true;
      }
    }
    return false;
  }

  private isSegmentBlockedForMovement(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    isCrawler: boolean
  ): boolean {
    for (const obs of this.obstacles) {
      if (!this.isObstacleBlockingMovement(obs, isCrawler, false)) continue;
      if (segmentIntersectsAABB(ax, az, bx, bz, obs.aabb)) return true;
    }
    return false;
  }

  private clampToMap(pos: THREE.Vector3, margin: number): void {
    const halfW = this.level.mapWidth * 0.5 - margin;
    const halfD = this.level.mapDepth * 0.5 - margin;
    pos.x = THREE.MathUtils.clamp(pos.x, -halfW, halfW);
    pos.z = THREE.MathUtils.clamp(pos.z, -halfD, halfD);
  }

  private hasClearLOS(
    from: THREE.Vector3,
    to: THREE.Vector3,
    targetIsCrouching: boolean
  ): boolean {
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const k = obs.def.kind;
      // Chain-link fences, gates, vents, propane, generators, and open-stilt watchtowers do not block sightlines
      if (
        k === 'fence_chainlink' ||
        k === 'gate' ||
        k === 'vent' ||
        k === 'propane' ||
        k === 'generator' ||
        k === 'watchtower'
      ) {
        continue;
      }
      // Hedges conceal crouching Alpha Z!
      if (k === 'hedge' && !targetIsCrouching) continue;

      if (segmentIntersectsAABB(from.x, from.z, to.x, to.z, obs.aabb)) {
        return false;
      }
    }
    return true;
  }

  private canHumanSeePoint(
    h: HumanEntity,
    pt: THREE.Vector3,
    targetIsCrouching: boolean
  ): boolean {
    const dx = pt.x - h.pos.x;
    const dz = pt.z - h.pos.z;
    const dist = Math.hypot(dx, dz);
    const effectiveRange = targetIsCrouching ? h.visionRange * 0.82 : h.visionRange;
    if (dist > effectiveRange) return false;
    if (dist < 0.75) return true;

    const fwdX = Math.sin(h.facingYaw);
    const fwdZ = Math.cos(h.facingYaw);
    const dot = (dx * fwdX + dz * fwdZ) / dist;
    if (dot < Math.cos(h.visionHalfAngleRad)) return false;

    return this.hasClearLOS(h.pos, pt, targetIsCrouching);
  }

  private findVisibleZombieForHuman(h: HumanEntity): ZombieEntity | null {
    for (const z of this.zombies) {
      if (!z.alive || !z.active) continue;
      const lowProfile = z.zClass === 'crawler';
      if (this.canHumanSeePoint(h, z.pos, lowProfile)) {
        return z;
      }
    }
    return null;
  }

  // =========================================================================
  // Target Finders & Interactive Queries
  // =========================================================================

  private findNearestLivingHuman(
    from: THREE.Vector3,
    groundOnly: boolean,
    maxDist = Infinity
  ): HumanEntity | null {
    let best: HumanEntity | null = null;
    let bestDist = maxDist;
    for (const h of this.humans) {
      if (!h.alive) continue;
      if (groundOnly && h.inWatchtowerId) continue;
      const d = from.distanceTo(h.pos);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  private findBiteTarget(): HumanEntity | null {
    let best: HumanEntity | null = null;
    let bestDist = 2.65;
    for (const h of this.humans) {
      if (!h.alive || h.inWatchtowerId) continue;
      const d = this.alphaPos.distanceTo(h.pos);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  private findNearbyOccupiedWatchtower(maxDist: number): ObstacleRuntime | null {
    for (const obs of this.obstacles) {
      if (obs.def.kind !== 'watchtower') continue;
      const hasGuard = this.humans.some((h) => h.alive && h.inWatchtowerId === obs.def.id);
      if (!hasGuard) continue;
      if (Math.hypot(obs.def.x - this.alphaPos.x, obs.def.z - this.alphaPos.z) < maxDist) {
        return obs;
      }
    }
    return null;
  }

  private findSabotageTarget(): ObstacleRuntime | null {
    let best: ObstacleRuntime | null = null;
    let bestDist = 3.05;

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const canOpenGate =
        obs.def.kind === 'gate' &&
        !obs.isOpen &&
        (!obs.def.locked || this.alphaPos.z < obs.def.z - 0.15);
      const actionable =
        (obs.def.kind === 'generator' && obs.generatorActive) ||
        canOpenGate ||
        (obs.def.kind === 'propane' && obs.fuseTimer <= 0);
      if (!actionable) continue;

      const d = Math.hypot(obs.def.x - this.alphaPos.x, obs.def.z - this.alphaPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = obs;
      }
    }
    return best;
  }

  private findShootAssistTarget(
    range: number
  ): {
    kind: 'propane' | 'human' | 'tower' | 'wood';
    pos: THREE.Vector3;
    human?: HumanEntity;
    obstacle?: ObstacleRuntime;
  } | null {
    const fwdX = Math.sin(this.alphaFacingYaw);
    const fwdZ = Math.cos(this.alphaFacingYaw);
    const minConeDot = Math.cos(THREE.MathUtils.degToRad(48));

    let bestScore = Infinity;
    let best: {
      kind: 'propane' | 'human' | 'tower' | 'wood';
      pos: THREE.Vector3;
      human?: HumanEntity;
      obstacle?: ObstacleRuntime;
    } | null = null;

    const consider = (
      kind: 'propane' | 'human' | 'tower' | 'wood',
      pos: THREE.Vector3,
      priorityBias: number,
      human?: HumanEntity,
      obstacle?: ObstacleRuntime
    ) => {
      const dx = pos.x - this.alphaPos.x;
      const dz = pos.z - this.alphaPos.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.2) return;
      const dot = (dx * fwdX + dz * fwdZ) / d;
      if (dot < minConeDot && d > 4.2) return;
      const skipLos = kind === 'tower' || (kind === 'human' && Boolean(human?.inWatchtowerId));
      if (!skipLos && !this.hasClearLOS(this.alphaPos, pos, false)) return;
      const anglePenalty = (1 - Math.max(0, dot)) * 8.0;
      const score = d + anglePenalty + priorityBias;
      if (score < bestScore) {
        bestScore = score;
        best = { kind, pos, human, obstacle };
      }
    };

    // Propane tanks (juicy priority when aimed near!)
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      if (obs.def.kind === 'propane') {
        consider('propane', new THREE.Vector3(obs.def.x, 0.8, obs.def.z), -1.8, undefined, obs);
      } else if (obs.def.kind === 'watchtower' && obs.powered) {
        consider('tower', new THREE.Vector3(obs.def.x, 4.2, obs.def.z), 1.5, undefined, obs);
      } else if (obs.def.kind === 'wall_wood_weak' && this.equippedWeapon === 'shotgun') {
        consider('wood', new THREE.Vector3(obs.def.x, 1.0, obs.def.z), 3.0, undefined, obs);
      }
    }

    // Living humans
    for (const h of this.humans) {
      if (!h.alive) continue;
      consider('human', h.pos, 0, h, undefined);
    }

    return best;
  }

  // =========================================================================
  // Preview Ghosts, Dynamic Spotlights & Bark Helpers
  // =========================================================================

  private updatePreviewGhosts(dt: number): void {
    if (this.previewTimer <= 0) return;
    this.previewTimer -= dt;
    const elapsed = 3.1 - this.previewTimer;

    for (const g of this.previewGhosts) {
      if (elapsed < g.startSec) {
        g.mesh.visible = false;
        continue;
      }
      g.mesh.visible = true;
      const t = THREE.MathUtils.clamp((elapsed - g.startSec) / Math.max(0.1, g.endSec - g.startSec), 0, 1);
      g.curve.getPoint(t, g.mesh.position);

      if (t >= 0.99 && !g.reached) {
        g.reached = true;
        if (g.zombieClass === 'screamer') {
          this.effects.spawnSonicRing(g.mesh.position);
        } else if (g.zombieClass === 'brute') {
          this.effects.spawnWoodShatter(g.mesh.position);
        } else if (g.zombieClass === 'crawler') {
          this.effects.spawnBiteBurst(g.mesh.position, true);
        } else {
          this.effects.spawnLureRipple(g.mesh.position);
        }
      }
    }

    if (this.previewTimer <= 0) {
      this.clearPreviewGhosts();
    }
  }

  private updateDynamicSpotlights(focusPos: THREE.Vector3): void {
    this.spotlightScratch.length = 0;

    // Powered watchtowers get top priority for wet asphalt specular bounce
    for (const obs of this.obstacles) {
      if (obs.def.kind !== 'watchtower' || !obs.powered) continue;
      const tx = obs.def.x + Math.sin(obs.sweepAngle) * 8.2;
      const tz = obs.def.z + Math.cos(obs.sweepAngle) * 8.2;
      this.spotlightScratch.push({
        pos: new THREE.Vector3(obs.def.x, obs.towerDeckY + 1.2, obs.def.z),
        target: new THREE.Vector3(tx, 0, tz),
        color: 0xfde047,
        intensity: 26,
        angle: 0.45,
        distance: 22,
      });
    }

    // Vent floodlights (Layer-2 Counter)
    for (const vf of this.ventFloodlights) {
      if (!vf.active) continue;
      this.spotlightScratch.push({
        pos: vf.pos,
        target: vf.target,
        color: 0xfef08a,
        intensity: 20,
        angle: 0.55,
        distance: 12,
      });
    }

    // Active guard flashlights
    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId) continue;
      const tx = h.pos.x + Math.sin(h.facingYaw) * 6.5;
      const tz = h.pos.z + Math.cos(h.facingYaw) * 6.5;
      this.spotlightScratch.push({
        pos: new THREE.Vector3(h.pos.x, 1.35, h.pos.z),
        target: new THREE.Vector3(tx, 0, tz),
        color: h.state === 'combat' ? 0xf87171 : 0xfde047,
        intensity: 14,
        angle: Math.min(0.65, h.visionHalfAngleRad),
        distance: Math.min(16, h.visionRange + 2),
      });
    }

    this.lighting.updateSpotlightPool(this.spotlightScratch, focusPos);
  }

  private triggerBark(
    speaker: string,
    text: string,
    tone: ActiveBark['tone'],
    durationSec = 3.4
  ): void {
    if (tone === 'human' && this.barkCooldown > 0 && this.activeBark?.tone !== 'human') {
      return;
    }
    this.activeBark = {
      speaker,
      text,
      tone,
      expiresAt: performance.now() + durationSec * 1000,
    };
    this.barkCooldown = 1.6;
  }

  // =========================================================================
  // HUD Snapshot & Result Payload
  // =========================================================================

  private countHumansRemaining(): number {
    let n = 0;
    for (const h of this.humans) {
      if (h.alive) n++;
    }
    return n;
  }

  private computeSurvivingOriginalSquad(): HordeCounts {
    // If mission ended before Execute Heist (e.g., Solo / Scout retreat), deployed squad stayed staged safely
    if (this.zombies.length === 0 && totalHorde(this.deployedSquad) > 0) {
      return cloneHorde(this.deployedSquad);
    }

    const counts = zeroHorde();
    for (const z of this.zombies) {
      // Only count original deployed units toward surviving squad (converted units are counted via humansBitten & crawlersCreatedFromBlast!)
      if (z.alive && !z.convertedInRaid) {
        counts[z.zClass] += 1;
      }
    }
    return counts;
  }

  private computeHordeAliveHUD(): HordeCounts {
    if (this.phase === 'scout' || this.phase === 'blueprint') {
      return cloneHorde(this.deployedSquad);
    }
    const counts = zeroHorde();
    for (const z of this.zombies) {
      if (z.alive) counts[z.zClass] += 1;
    }
    return counts;
  }

  private buildResultPayload(victory: boolean, retreated: boolean): MissionResultPayload {
    return {
      level: this.level,
      deployed: cloneHorde(this.deployedSquad),
      surviving: this.computeSurvivingOriginalSquad(),
      victory,
      retreated,
      durationSec: Math.max(1, Math.round(this.missionElapsedSec)),
      humansBitten: this.humansBitten,
      humansShot: this.humansShot,
      crawlersCreatedFromBlast: this.crawlersCreatedFromBlast,
      spottedDuringScout: this.spottedDuringScout,
      nemesisBitten: this.nemesisBitten,
      nemesisEscaped: this.nemesisEscaped,
    };
  }

  public getHUDState(): MissionHUDState {
    const hordeAlive = this.computeHordeAliveHUD();
    const goACount = this.zombies.filter((z) => z.alive && !z.active && z.goCode === 'A').length;
    const goBCount = this.zombies.filter((z) => z.alive && !z.active && z.goCode === 'B').length;

    const biteTarget = this.findBiteTarget();
    const sabTarget = this.findSabotageTarget();
    let sabotageLabel = 'SABOTAGE';
    if (sabTarget) {
      if (sabTarget.def.kind === 'generator') sabotageLabel = 'CUT POWER';
      else if (sabTarget.def.kind === 'gate') sabotageLabel = 'OPEN GATE';
      else if (sabTarget.def.kind === 'propane') sabotageLabel = 'CRACK TANK';
    }

    const ammo =
      this.equippedWeapon === 'none' ? 0 : this.ammoByWeapon[this.equippedWeapon];
    const maxAmmo =
      this.equippedWeapon === 'none' ? 0 : this.maxAmmoByWeapon[this.equippedWeapon];

    return {
      phase: this.phase,
      levelName: this.level.name,
      alphaHp: Math.ceil(this.alphaHp),
      alphaMaxHp: this.alphaMaxHp,
      suspicion: this.globalSuspicion,
      baseAlerted: this.baseAlerted,
      isCrouching: this.isCrouching,
      inShadow: this.inShadow,
      humansRemaining: this.countHumansRemaining(),
      humansTotal: this.humansTotal,
      hordeAlive,
      totalHordeAlive: totalHorde(hordeAlive),
      stagedUnassigned: cloneHorde(this.stagedUnassigned),
      orders: this.orders.map((o) => ({ ...o, targetPos: { ...o.targetPos } })),
      goACount,
      goBCount,
      goAFired: this.goAFired,
      goBFired: this.goBFired,
      canBite: Boolean(biteTarget || this.findNearbyOccupiedWatchtower(3.4)),
      canSabotage: Boolean(sabTarget),
      sabotageLabel,
      equippedWeapon: this.equippedWeapon,
      unlockedWeapons: [...this.unlockedWeapons],
      ammo,
      maxAmmo,
      activeBark: this.activeBark ? { ...this.activeBark } : null,
      scoutedPercent: this.fogOfWar.getScoutedPercent(),
      activeCounters: [...this.activeCounters],
      slowMoActive: this.phase === 'tactical_pause',
      goCinematicLabel: this.goCinematicLabel,
    };
  }

  private emitHUD(): void {
    this.callbacks.onHUDUpdate(this.getHUDState());
  }

  // =========================================================================
  // Cleanup & WebGL Resource Disposal
  // =========================================================================

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    sound.setRainAmbience(false);

    this.clearPreviewGhosts();
    this.clearGroup(this.obstacleGroup);
    this.clearGroup(this.entityGroup);
    this.clearGroup(this.markersGroup);
    this.clearGroup(this.powerLineGroup);
    this.clearGroup(this.envGroup);

    this.effects.dispose();
    this.fogOfWar.dispose();
    this.lighting.dispose();

    this.obstacles = [];
    this.humans = [];
    this.zombies = [];
    this.ventFloodlights = [];
    this.orders = [];
  }
}
