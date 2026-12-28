import * as THREE from 'three';
import { MAX_HERO_DEPLOY_SOLO, ZOMBIE_CLASSES } from '../data/classes';
import { ALL_LEVELS } from '../data/levels';
import { sound } from '../render/audio';
import { FpsViewmodel } from '../render/fpsViewmodel';
import { DynamicLightingRig, type CampfireLightSource } from '../render/lighting';
import { createHumanMesh, createZombieMesh, type AnimatedRig } from '../render/models';
import { createWetAsphaltTextures } from '../render/textures';
import { saveStore } from '../state/saveStore';
import type { InputState, SaveState, ZombieClass } from '../types';
import { CameraRig } from './CameraRig';

export interface OverworldCompassPip {
  id: string;
  label: string;
  kind: 'garage' | 'stronghold' | 'hero' | 'signpost' | 'cache';
  /** Relative bearing in radians (-PI..PI, 0 = dead ahead). */
  bearing: number;
  distanceM: number;
  color: string;
  locked?: boolean;
  cleared?: boolean;
}

export interface OverworldSignpostDest {
  id: string;
  label: string;
  sublabel: string;
  kind: 'garage' | 'stronghold';
  unlocked: boolean;
  cleared: boolean;
}

export interface OverworldWorldMarker {
  id: string;
  label: string;
  sublabel: string;
  kind: 'garage' | 'stronghold' | 'hero' | 'signpost' | 'straggler' | 'cache';
  color: string;
  screenX: number;
  screenY: number;
  distanceM: number;
}

export interface OverworldHUDState {
  zoneName: string;
  playerYaw: number;
  isCrouching: boolean;
  isSprinting: boolean;
  supplies: number;
  mutagen: number;
  bioFeed: number;
  selectedHeroes: Array<{ id: ZombieClass; callsign: string; color: string }>;
  promptLabel: string | null;
  promptKind: 'garage' | 'stronghold' | 'hero' | 'signpost' | 'cache' | 'locked' | null;
  canBite: boolean;
  callout: { id: number; text: string; tone: 'emerald' | 'gold' | 'cyan' } | null;
  compassPips: OverworldCompassPip[];
  worldMarkers: OverworldWorldMarker[];
  signpostOpen: boolean;
  signpostDestinations: OverworldSignpostDest[];
}

export interface OverworldCallbacks {
  onHUDUpdate: (hud: OverworldHUDState) => void;
  onEnterGarage: () => void;
  onEnterStronghold: (levelId: string) => void;
}

interface AABBCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface StrongholdGateRuntime {
  levelId: string;
  shortName: string;
  x: number;
  z: number;
  spawnX: number;
  spawnZ: number;
  beaconMat: THREE.MeshBasicMaterial;
  barricadeGroup: THREE.Group;
  unlocked: boolean;
  cleared: boolean;
}

interface HeroRescueRuntime {
  heroId: ZombieClass;
  callsign: string;
  prompt: string;
  landmark: string;
  x: number;
  z: number;
  rescued: boolean;
  rig: AnimatedRig | null;
  doorMesh: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface StragglerRuntime {
  id: string;
  x: number;
  z: number;
  alive: boolean;
  rig: AnimatedRig;
  phase: number;
}

interface SupplyCacheRuntime {
  id: string;
  x: number;
  z: number;
  looted: boolean;
  mesh: THREE.Group;
  glowMat: THREE.MeshBasicMaterial;
}

interface SignpostRuntime {
  id: string;
  x: number;
  z: number;
  label: string;
}

const WORLD_HALF_X = 88;
const WORLD_HALF_Z = 73;
const PLAYER_RADIUS = 0.72;
const RIVER_MIN_Z = 1.5;
const RIVER_MAX_Z = 10.5;
const WEST_BRIDGE_X = -22;
const EAST_BRIDGE_X = 14;
const BRIDGE_HALF_W = 5.4;

const STRONGHOLD_SPOTS: Array<{ levelId: string; x: number; z: number; spawnOffsetZ: number }> = [
  { levelId: 'r1_s1_oakridge', x: -28, z: 28, spawnOffsetZ: 6.5 },
  { levelId: 'r1_s2_strip_mall', x: 28, z: 24, spawnOffsetZ: 6.5 },
  { levelId: 'r1_s3_pinecrest_hoa', x: -42, z: -8, spawnOffsetZ: 6.5 },
  { levelId: 'r2_s4_substation', x: 34, z: -14, spawnOffsetZ: 6.5 },
  { levelId: 'r2_s5_freight_yard', x: -24, z: -44, spawnOffsetZ: 6.5 },
  { levelId: 'r2_s6_civic_hq', x: 18, z: -54, spawnOffsetZ: 6.5 },
];

const HERO_RESCUE_SPOTS: Array<{
  heroId: ZombieClass;
  x: number;
  z: number;
  prompt: string;
  landmark: string;
  rotY: number;
}> = [
  { heroId: 'crawler', x: -14, z: 38, prompt: 'PRY CULVERT GRATE', landmark: 'Tipped Ambulance', rotY: 0.4 },
  { heroId: 'skittish', x: 16, z: 36, prompt: 'CUT FUSE BOX', landmark: 'Sparking Shed', rotY: -0.5 },
  { heroId: 'brute', x: -36, z: 14.5, prompt: 'RELEASE VAN LOCK', landmark: 'Prison Van', rotY: 0.8 },
  { heroId: 'kamikaze', x: 28, z: 15.5, prompt: 'POP PRESSURE VALVE', landmark: 'Hazmat Tanker', rotY: -0.9 },
];

const STRAGGLER_SPOTS: Array<{ id: string; x: number; z: number }> = [
  { id: 'ow_strag_1', x: -10, z: 22 },
  { id: 'ow_strag_2', x: 10, z: 19 },
  { id: 'ow_strag_3', x: -16, z: -22 },
];

const CACHE_SPOTS: Array<{ id: string; x: number; z: number }> = [
  { id: 'ow_cache_1', x: -34, z: 42 },
  { id: 'ow_cache_2', x: 32, z: 39 },
  { id: 'ow_cache_3', x: -6, z: -12 },
  { id: 'ow_cache_4', x: 44, z: -2 },
];

const SIGNPOST_SPOTS: SignpostRuntime[] = [
  { id: 'sp_garage', x: 6.5, z: 49, label: 'GARAGE SIGNPOST' },
  { id: 'sp_cross', x: 0, z: 18, label: 'VALLEY CROSSROADS' },
];

const GARAGE_POS = { x: 0, z: 57 };

export class OverworldSession {
  private readonly scene = new THREE.Scene();
  private readonly worldGroup = new THREE.Group();
  private readonly cameraRig: CameraRig;
  private readonly lighting: DynamicLightingRig;
  private readonly fpsViewmodel: FpsViewmodel;
  private readonly callbacks: OverworldCallbacks;

  private readonly colliders: AABBCollider[] = [];
  private readonly gates: StrongholdGateRuntime[] = [];
  private readonly rescues: HeroRescueRuntime[] = [];
  private readonly stragglers: StragglerRuntime[] = [];
  private readonly caches: SupplyCacheRuntime[] = [];
  private readonly campfireSources: CampfireLightSource[] = [];
  private eastBridgeBarricade: THREE.Group | null = null;
  private eastBridgeColliderIdx = -1;
  private waterMesh: THREE.Mesh | null = null;
  private sparkMeshes: THREE.Mesh[] = [];

  private playerPos = new THREE.Vector3(0, 0, 47);
  private playerVelY = 0;
  private crouchToggle = false;
  private sprintToggle = false;
  private isGrounded = true;
  private signpostOpen = false;

  private saveSnap: SaveState;
  private calloutIdSeq = 1;
  private activeCallout: { id: number; text: string; tone: 'emerald' | 'gold' | 'cyan'; timer: number } | null = null;
  private hudEmitAccum = 0;
  private posSaveAccum = 0;
  private elapsed = 0;
  private disposed = false;

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();

  constructor(save: SaveState, callbacks: OverworldCallbacks, spawnOverride?: { x: number; z: number }) {
    this.saveSnap = save;
    this.callbacks = callbacks;

    const aspect =
      typeof window !== 'undefined' && window.innerHeight > 0
        ? window.innerWidth / window.innerHeight
        : 16 / 9;

    this.scene.add(this.worldGroup);
    this.cameraRig = new CameraRig(aspect, WORLD_HALF_X * 2, WORLD_HALF_Z * 2);
    this.lighting = new DynamicLightingRig(this.scene, save.settings.quality);
    this.lighting.applyBiomeTheme('lumberyard');

    this.fpsViewmodel = new FpsViewmodel(aspect);
    this.fpsViewmodel.setWeapon('none', true);

    this.buildTerrainAndRoads();
    this.buildNaturalFunneling();
    this.buildRiverAndBridges();
    this.buildHavenGarage();
    this.buildStrongholdGates();
    this.buildHeroRescues();
    this.buildStragglers();
    this.buildSupplyCaches();
    this.buildSignposts();

    const start = spawnOverride ?? save.overworldPos ?? { x: 0, z: 47 };
    const safeX = THREE.MathUtils.clamp(start.x, -WORLD_HALF_X + 12, WORLD_HALF_X - 12);
    const safeZ = THREE.MathUtils.clamp(start.z, -WORLD_HALF_Z + 12, WORLD_HALF_Z - 12);
    this.playerPos.set(safeX, 0, safeZ);
    if (this.isPointBlocked(this.playerPos.x, this.playerPos.z)) {
      this.playerPos.set(0, 0, 47);
    }

    this.cameraRig.snapToPlayer(this.playerPos, 0, false);

    sound.setEnabled(save.settings.soundEnabled);
    sound.setRainAmbience(true);
    sound.setTensionLevel(0.12);

    this.emitHUD();
  }

  private addBoxCollider(cx: number, cz: number, w: number, d: number): number {
    const idx = this.colliders.length;
    this.colliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
    });
    return idx;
  }

  private buildTerrainAndRoads(): void {
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x16261d,
      roughness: 0.94,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 210), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    const wet = createWetAsphaltTextures();
    const mapTex = wet.map.clone();
    mapTex.repeat.set(3, 12);
    mapTex.needsUpdate = true;
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x8f9ab0,
      map: mapTex,
      roughness: 0.58,
      metalness: 0.22,
    });

    const addRoad = (x: number, z: number, w: number, d: number, ry = 0): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = ry;
      m.position.set(x, 0.03, z);
      m.receiveShadow = true;
      this.worldGroup.add(m);
    };

    // Main Highway 9 north-south spine + spur avenues to Garage, Bridges, and all 6 Strongholds
    addRoad(0, 34, 8.5, 42);
    addRoad(WEST_BRIDGE_X, 20, 7.2, 68);
    addRoad(EAST_BRIDGE_X, 2, 7.6, 98);
    addRoad(-12, 28, 34, 6.2); // Garage crossroad -> Oakridge
    addRoad(14, 24, 34, 6.2); // Crossroad -> Strip Mall
    addRoad(-10, -24, 64, 6.2); // North loop road
    addRoad(-32, -8, 22, 5.4); // Pinecrest spur
    addRoad(24, -14, 22, 5.4); // Substation spur
    addRoad(-16, -44, 26, 5.4); // Freight Yard spur
    addRoad(16, -54, 20, 5.4); // Civic HQ spur

    // Reflective faded yellow center dashes leading the eye down Highway 9
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55, depthWrite: false });
    for (let z = 49; z >= 15; z -= 4.2) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 2.0), dashMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(0, 0.045, z);
      this.worldGroup.add(d);
    }
    for (let z = 46; z >= -36; z -= 4.8) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1.8), dashMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(WEST_BRIDGE_X, 0.045, z);
      this.worldGroup.add(d);
    }

    // Subtle wooden roadside utility poles guiding sightlines
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.9 });
    for (let z = 44; z >= 18; z -= 13) {
      for (const px of [-5.8, 5.8]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 6.8, 6), poleMat);
        pole.position.set(px, 3.4, z);
        const cross = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.16), poleMat);
        cross.position.set(px, 6.2, z);
        this.worldGroup.add(pole, cross);
      }
    }
  }

  /**
   * Natural environmental funneling (ZERO invisible walls):
   * Every collider corresponds directly to a visible rock cliff, boulder, fallen log, or jackknifed truck.
   */
  private buildNaturalFunneling(): void {
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x26313a, roughness: 0.95 });
    const cliffTopMat = new THREE.MeshStandardMaterial({ color: 0x1b2c22, roughness: 0.96 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2a1e16, roughness: 0.95 });
    const pine1 = new THREE.MeshStandardMaterial({ color: 0x0f251b, roughness: 0.92 });
    const pine2 = new THREE.MeshStandardMaterial({ color: 0x183827, roughness: 0.9 });

    const addCliffWall = (cx: number, cz: number, w: number, d: number, h: number): void => {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cliffMat);
      base.position.y = h * 0.5;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 1.4, d * 0.94), cliffTopMat);
      cap.position.y = h + 0.6;
      grp.add(base, cap);
      grp.position.set(cx, 0, cz);
      this.worldGroup.add(grp);
      this.addBoxCollider(cx, cz, w, d);
    };

    // Enclosing canyon rim matching physical colliders
    addCliffWall(0, -70, 176, 12, 16); // North mountain wall
    addCliffWall(0, 70, 176, 12, 14); // South ridge behind Haven Garage
    addCliffWall(-80, 0, 14, 152, 16); // West canyon face
    addCliffWall(80, 0, 14, 152, 16); // East canyon face

    // Scenic rocky outcrops framing the valley floor
    const outcrops: Array<[number, number, number, number, number]> = [
      [-56, 36, 18, 12, 9],
      [56, 34, 18, 14, 10],
      [-58, -32, 16, 18, 11],
      [58, -36, 20, 16, 12],
      [0, -34, 14, 10, 7],
    ];
    for (const [ox, oz, ow, od, oh] of outcrops) {
      addCliffWall(ox, oz, ow, od, oh);
    }

    // Pine trees lining the canyon floor outside roadways
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6);
    const cone1 = new THREE.ConeGeometry(2.3, 5.2, 7);
    const cone2 = new THREE.ConeGeometry(1.6, 4.0, 7);
    const addPine = (tx: number, tz: number, sc: number, solid = true): void => {
      const t = new THREE.Group();
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.y = 1.3;
      const l1 = new THREE.Mesh(cone1, pine1);
      l1.position.y = 4.0;
      const l2 = new THREE.Mesh(cone2, pine2);
      l2.position.y = 6.5;
      t.add(tr, l1, l2);
      t.position.set(tx, 0, tz);
      t.scale.setScalar(sc);
      this.worldGroup.add(t);
      if (solid) this.addBoxCollider(tx, tz, 1.3 * sc, 1.3 * sc);
    };

    const treeSpots: Array<[number, number, number]> = [
      [-42, 48, 1.2], [-34, 52, 1.1], [-22, 50, 1.0], [-14, 54, 1.25],
      [14, 54, 1.2], [24, 50, 1.05], [36, 52, 1.15], [44, 46, 1.3],
      [-44, 24, 1.1], [-46, 16, 1.2], [44, 20, 1.15], [46, 14, 1.25],
      [-32, -2, 1.1], [-8, -4, 1.0], [2, -6, 1.2], [26, -4, 1.1],
      [-48, -22, 1.3], [-42, -40, 1.2], [-10, -52, 1.1], [34, -46, 1.25],
      [48, -28, 1.2], [38, -56, 1.35], [-36, -58, 1.3], [6, -60, 1.1],
    ];
    for (const [tx, tz, sc] of treeSpots) addPine(tx, tz, sc);

    // Jackknifed abandoned semi-truck roadblock on far West Highway edge
    const truckMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.7, metalness: 0.4 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 });
    const trailer = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.2, 2.8), truckMat);
    trailer.position.set(-64, 1.6, 18);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 2.7), cabMat);
    cab.position.set(-57.5, 1.3, 18.6);
    this.worldGroup.add(trailer, cab);
    this.addBoxCollider(-62, 18, 13.5, 3.2);

    // Fallen log natural funnel guiding players toward Vent's culvert
    const fallenLog = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 8.5, 8), trunkMat);
    fallenLog.rotation.z = Math.PI / 2;
    fallenLog.position.set(-19.5, 0.45, 42);
    this.worldGroup.add(fallenLog);
    this.addBoxCollider(-19.5, 42, 8.6, 1.1);
  }

  private buildRiverAndBridges(): void {
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b2536,
      roughness: 0.22,
      metalness: 0.75,
      emissive: 0x061926,
      emissiveIntensity: 0.4,
    });
    this.waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(158, RIVER_MAX_Z - RIVER_MIN_Z), waterMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.set(0, -0.18, (RIVER_MIN_Z + RIVER_MAX_Z) * 0.5);
    this.worldGroup.add(this.waterMesh);

    // Visible steep river rock banks & water colliders leaving exact gaps for the two bridges
    const bankMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    const addRiverBlock = (x1: number, x2: number): void => {
      const w = x2 - x1;
      const cx = (x1 + x2) * 0.5;
      const cz = (RIVER_MIN_Z + RIVER_MAX_Z) * 0.5;
      const d = RIVER_MAX_Z - RIVER_MIN_Z;
      for (const rz of [RIVER_MIN_Z, RIVER_MAX_Z]) {
        const bank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, 0.8), bankMat);
        bank.position.set(cx, 0.14, rz);
        this.worldGroup.add(bank);
      }
      this.addBoxCollider(cx, cz, w, d - 0.6);
    };
    addRiverBlock(-74, WEST_BRIDGE_X - BRIDGE_HALF_W);
    addRiverBlock(WEST_BRIDGE_X + BRIDGE_HALF_W, EAST_BRIDGE_X - BRIDGE_HALF_W);
    addRiverBlock(EAST_BRIDGE_X + BRIDGE_HALF_W, 74);

    // West Timber Bridge (open)
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x5c3d26, roughness: 0.88 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3b2819, roughness: 0.9 });
    const westDeck = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_HALF_W * 2, 0.25, 11.4), plankMat);
    westDeck.position.set(WEST_BRIDGE_X, 0.06, 6);
    this.worldGroup.add(westDeck);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 11.4), railMat);
      rail.position.set(WEST_BRIDGE_X + sx * (BRIDGE_HALF_W - 0.2), 0.65, 6);
      this.worldGroup.add(rail);
    }

    // East Highway 9 Concrete Bridge (barricaded until Sector 2 / Substation unlocks)
    const concMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const eastDeck = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_HALF_W * 2, 0.28, 11.6), concMat);
    eastDeck.position.set(EAST_BRIDGE_X, 0.08, 6);
    this.worldGroup.add(eastDeck);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.15, 11.6), concMat);
      rail.position.set(EAST_BRIDGE_X + sx * (BRIDGE_HALF_W - 0.2), 0.72, 6);
      this.worldGroup.add(rail);
    }

    const eastUnlocked = saveStore.isStrongholdUnlocked('r2_s4_substation');
    this.eastBridgeBarricade = new THREE.Group();
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
    const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (let i = -1; i <= 1; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.25, 1.0), barrierMat);
      b.position.set(EAST_BRIDGE_X + i * 3.4, 0.65, 9.6);
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), redMat);
      light.position.set(EAST_BRIDGE_X + i * 3.4, 1.45, 9.6);
      this.eastBridgeBarricade.add(b, light);
    }
    this.eastBridgeBarricade.visible = !eastUnlocked;
    this.worldGroup.add(this.eastBridgeBarricade);
    if (!eastUnlocked) {
      this.eastBridgeColliderIdx = this.addBoxCollider(EAST_BRIDGE_X, 9.6, 10.6, 1.4);
    }
  }

  private buildHavenGarage(): void {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x293548, roughness: 0.82, metalness: 0.2 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1c2533, roughness: 0.78 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x3f4c5e, roughness: 0.55, metalness: 0.5 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(12, 5.2, 8), wallMat);
    body.position.set(GARAGE_POS.x, 2.6, GARAGE_POS.z);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.5, 9.2), roofMat);
    roof.position.set(GARAGE_POS.x, 5.35, GARAGE_POS.z);
    const door = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.0, 0.25), doorMat);
    door.position.set(GARAGE_POS.x, 1.5, GARAGE_POS.z - 4.02);
    const glowStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 0.38),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide })
    );
    glowStrip.position.set(GARAGE_POS.x, 3.15, GARAGE_POS.z - 4.18);
    const groundGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(6.0, 2.4),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    groundGlow.rotation.x = -Math.PI / 2;
    groundGlow.position.set(GARAGE_POS.x, 0.05, GARAGE_POS.z - 5.2);

    this.worldGroup.add(body, roof, door, glowStrip, groundGlow);
    this.addBoxCollider(GARAGE_POS.x, GARAGE_POS.z, 12.2, 8.2);
    this.campfireSources.push({
      pos: new THREE.Vector3(GARAGE_POS.x, 2.4, GARAGE_POS.z - 5.0),
      intensity: 12,
      distance: 18,
      color: 0xffb854,
      flicker: false,
    });
  }

  private buildStrongholdGates(): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.5 });
    const shedMat = new THREE.MeshStandardMaterial({ color: 0x222c3a, roughness: 0.8 });

    for (const s of STRONGHOLD_SPOTS) {
      const lvl = ALL_LEVELS.find((l) => l.id === s.levelId);
      if (!lvl) continue;
      const unlocked = saveStore.isStrongholdUnlocked(s.levelId);
      const cleared = Boolean(this.saveSnap.records[s.levelId]?.cleared);

      const g = new THREE.Group();
      g.position.set(s.x, 0, s.z);

      // Gate pillars + overhead sign beam
      for (const sx of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.8, 0.9), steelMat);
        pillar.position.set(sx * 3.8, 2.4, 0);
        g.add(pillar);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.65, 0.8), steelMat);
      beam.position.set(0, 4.6, 0);
      g.add(beam);

      // Guard booth behind gate
      const booth = new THREE.Mesh(new THREE.BoxGeometry(10.4, 3.2, 4.2), shedMat);
      booth.position.set(0, 1.6, -2.8);
      g.add(booth);

      // Beacon light (emerald cleared / amber open / crimson locked)
      const bColor = cleared ? 0x4ade80 : unlocked ? 0xf59e0b : 0xef4444;
      const beaconMat = new THREE.MeshBasicMaterial({ color: bColor });
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.2, 8), beaconMat);
      beacon.position.set(0, 5.5, 0);
      g.add(beacon);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.3, 2.8, 28),
        new THREE.MeshBasicMaterial({ color: bColor, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.06, 2.5);
      g.add(ring);

      const barricadeGroup = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.2, 0.4), steelMat);
      bar.position.set(0, 0.9, 0);
      barricadeGroup.add(bar);
      barricadeGroup.visible = !unlocked;
      g.add(barricadeGroup);

      this.worldGroup.add(g);
      this.addBoxCollider(s.x, s.z - 2.8, 10.6, 4.4);

      this.gates.push({
        levelId: s.levelId,
        shortName: lvl.shortName || lvl.name,
        x: s.x,
        z: s.z + 2.4,
        spawnX: s.x,
        spawnZ: s.z + s.spawnOffsetZ,
        beaconMat,
        barricadeGroup,
        unlocked,
        cleared,
      });
    }
  }

  private buildHeroRescues(): void {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, metalness: 0.45 });
    const whiteVanMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
    const hazmatMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.52, metalness: 0.35 });
    const prisonMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.35 });
    const shedMat = new THREE.MeshStandardMaterial({ color: 0x3f4e5c, roughness: 0.85 });

    for (let i = 0; i < HERO_RESCUE_SPOTS.length; i++) {
      const sp = HERO_RESCUE_SPOTS[i];
      const heroState = this.saveSnap.heroes[sp.heroId];
      const rescued = Boolean(heroState?.unlocked);
      const spec = ZOMBIE_CLASSES[sp.heroId];

      const grp = new THREE.Group();
      grp.position.set(sp.x, 0, sp.z);
      grp.rotation.y = sp.rotY;

      // Distinct environmental trap shell per Hero
      if (sp.heroId === 'crawler') {
        const amb = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 4.8), whiteVanMat);
        amb.position.set(-1.1, 1.0, -1.6);
        amb.rotation.z = 0.28;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.28, 4.85), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
        stripe.position.set(-1.1, 1.05, -1.6);
        stripe.rotation.z = 0.28;
        grp.add(amb, stripe);
      } else if (sp.heroId === 'skittish') {
        const shed = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.7, 2.6), shedMat);
        shed.position.set(0, 1.35, -1.6);
        const spark = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        spark.position.set(1.2, 1.5, -0.2);
        this.sparkMeshes.push(spark);
        grp.add(shed, spark);
      } else if (sp.heroId === 'brute') {
        const van = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 5.6), prisonMat);
        van.position.set(-1.4, 1.2, -1.2);
        van.rotation.z = -0.35;
        grp.add(van);
      } else {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 5.0, 12), hazmatMat);
        tank.rotation.z = Math.PI / 2;
        tank.position.set(0, 1.35, -1.8);
        grp.add(tank);
      }

      // Physical barred grate door that lets you clearly see the trapped Hero inside and swings open upon rescue
      const doorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 2.0, 0.08),
        new THREE.MeshBasicMaterial({ color: 0x64748b, wireframe: true, transparent: true, opacity: 0.72 })
      );
      doorMesh.position.set(0, 1.0, 0.85);
      // Add crisp steel vertical bars on top of the grate so it reads unmistakably as a cage
      const barGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.0, 6);
      for (const bx of [-0.95, -0.48, 0, 0.48, 0.95]) {
        const bar = new THREE.Mesh(barGeo, metalMat);
        bar.position.set(bx, 0, 0);
        doorMesh.add(bar);
      }
      const railGeo = new THREE.BoxGeometry(2.45, 0.1, 0.1);
      for (const by of [-0.95, 0.95]) {
        const rail = new THREE.Mesh(railGeo, metalMat);
        rail.position.set(0, by, 0);
        doorMesh.add(rail);
      }
      if (rescued) {
        doorMesh.rotation.y = Math.PI * 0.62;
        doorMesh.position.x = -1.2;
      }
      grp.add(doorMesh);

      const beaconColor = rescued ? 0x334155 : spec.hexColor;
      const beaconMat = new THREE.MeshBasicMaterial({ color: beaconColor });
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, rescued ? 1.2 : 5.8, 8), beaconMat);
      beacon.position.set(0, rescued ? 1.6 : 3.2, 0);
      grp.add(beacon);

      let rig: AnimatedRig | null = null;
      if (!rescued) {
        rig = createZombieMesh(sp.heroId, heroState?.equippedCosmetic ?? 'default');
        rig.group.position.set(0, 0, -0.1);
        grp.add(rig.group);
      }

      this.worldGroup.add(grp);
      this.addBoxCollider(sp.x, sp.z - 1.6, 3.0, 2.4);

      this.rescues.push({
        heroId: sp.heroId,
        callsign: heroState?.callsign ?? spec.defaultCallsign,
        prompt: sp.prompt,
        landmark: sp.landmark,
        x: sp.x,
        z: sp.z,
        rescued,
        rig,
        doorMesh,
        beaconMat,
        phase: i * 1.4,
      });
    }
  }

  private buildStragglers(): void {
    const logMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.92 });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

    for (let i = 0; i < STRAGGLER_SPOTS.length; i++) {
      const sp = STRAGGLER_SPOTS[i];
      const fire = new THREE.Group();
      fire.position.set(sp.x, 0, sp.z);
      for (let k = 0; k < 3; k++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6), logMat);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = (k * Math.PI) / 3;
        log.position.y = 0.08;
        fire.add(log);
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 6), emberMat);
      flame.position.y = 0.36;
      fire.add(flame);
      this.worldGroup.add(fire);

      const rig = createHumanMesh('civilian');
      rig.group.position.set(sp.x + 1.45, 0, sp.z + 0.4);
      rig.group.rotation.y = -Math.PI * 0.6;
      this.worldGroup.add(rig.group);

      this.campfireSources.push({
        pos: new THREE.Vector3(sp.x, 0.9, sp.z),
        intensity: 11,
        distance: 14,
        color: 0xff9b40,
        flicker: true,
      });

      this.stragglers.push({
        id: sp.id,
        x: sp.x + 1.45,
        z: sp.z + 0.4,
        alive: true,
        rig,
        phase: i * 1.9,
      });
    }
  }

  private buildSupplyCaches(): void {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.72, metalness: 0.25 });
    for (const sp of CACHE_SPOTS) {
      const mesh = new THREE.Group();
      mesh.position.set(sp.x, 0, sp.z);
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 0.72), crateMat);
      box.position.y = 0.33;
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.76), glowMat);
      strip.position.y = 0.62;
      mesh.add(box, strip);
      this.worldGroup.add(mesh);

      this.caches.push({ id: sp.id, x: sp.x, z: sp.z, looted: false, mesh, glowMat });
    }
  }

  private buildSignposts(): void {
    const wood = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.9 });
    const signGlow = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (const sp of SIGNPOST_SPOTS) {
      const g = new THREE.Group();
      g.position.set(sp.x, 0, sp.z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 6), wood);
      post.position.y = 1.4;
      const board1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.36, 0.1), wood);
      board1.position.set(0.3, 2.3, 0);
      board1.rotation.y = 0.25;
      const board2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 0.1), wood);
      board2.position.set(-0.25, 1.85, 0);
      board2.rotation.y = -0.35;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), signGlow);
      cap.position.y = 2.9;
      g.add(post, board1, board2, cap);
      this.worldGroup.add(g);
    }
  }

  private isPointBlocked(x: number, z: number): boolean {
    for (const c of this.colliders) {
      if (
        x + PLAYER_RADIUS > c.minX &&
        x - PLAYER_RADIUS < c.maxX &&
        z + PLAYER_RADIUS > c.minZ &&
        z - PLAYER_RADIUS < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private resolveMovement(nx: number, nz: number): void {
    const curX = this.playerPos.x;
    const curZ = this.playerPos.z;
    if (!this.isPointBlocked(nx, curZ)) {
      this.playerPos.x = nx;
    }
    if (!this.isPointBlocked(this.playerPos.x, nz)) {
      this.playerPos.z = nz;
    }
  }

  private pushCallout(text: string, tone: 'emerald' | 'gold' | 'cyan', duration = 2.6): void {
    this.activeCallout = { id: this.calloutIdSeq++, text, tone, timer: duration };
  }

  public warmUp(renderer: THREE.WebGLRenderer): void {
    const env = this.lighting.bakeEnvironment(renderer);
    if (env) {
      this.scene.environment = env;
      this.fpsViewmodel.setEnvironment(env);
    }
    renderer.render(this.scene, this.cameraRig.camera);
    this.fpsViewmodel.warmUp(renderer);
  }

  public resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
    this.fpsViewmodel.resize(width, height);
  }

  public getPlayerPos(): { x: number; z: number } {
    return { x: this.playerPos.x, z: this.playerPos.z };
  }

  public syncSave(save: SaveState): void {
    this.saveSnap = save;
    const eastUnlocked = saveStore.isStrongholdUnlocked('r2_s4_substation');
    if (eastUnlocked && this.eastBridgeBarricade) {
      this.eastBridgeBarricade.visible = false;
      if (this.eastBridgeColliderIdx >= 0) {
        this.colliders[this.eastBridgeColliderIdx] = { minX: 9999, maxX: 9999, minZ: 9999, maxZ: 9999 };
        this.eastBridgeColliderIdx = -1;
      }
    }
    for (const gate of this.gates) {
      gate.unlocked = saveStore.isStrongholdUnlocked(gate.levelId);
      gate.cleared = Boolean(save.records[gate.levelId]?.cleared);
      const col = gate.cleared ? 0x4ade80 : gate.unlocked ? 0xf59e0b : 0xef4444;
      gate.beaconMat.color.setHex(col);
      gate.barricadeGroup.visible = !gate.unlocked;
    }
    this.emitHUD();
  }

  public toggleCrouch(): void {
    this.crouchToggle = !this.crouchToggle;
    if (this.crouchToggle) this.sprintToggle = false;
    sound.playClick();
    this.emitHUD();
  }

  public toggleSprint(): void {
    this.sprintToggle = !this.sprintToggle;
    if (this.sprintToggle) this.crouchToggle = false;
    this.emitHUD();
  }

  public actionJump(): void {
    if (!this.isGrounded) return;
    this.playerVelY = 6.2;
    this.isGrounded = false;
    sound.playFootstep(true);
  }

  public closeSignpost(): void {
    this.signpostOpen = false;
    this.emitHUD();
  }

  public fastTravelTo(destId: string): void {
    this.signpostOpen = false;
    if (destId === 'garage') {
      this.playerPos.set(0, 0, 47);
      this.cameraRig.snapToPlayer(this.playerPos, 0, false);
      saveStore.setOverworldPos(0, 47);
      sound.playScan();
      this.pushCallout('FAST TRAVEL → HAVEN CREEK GARAGE', 'cyan', 2.0);
      this.emitHUD();
      return;
    }
    const gate = this.gates.find((g) => g.levelId === destId && g.unlocked);
    if (!gate) return;
    this.playerPos.set(gate.spawnX, 0, gate.spawnZ);
    this.cameraRig.snapToPlayer(this.playerPos, 0, false);
    saveStore.setOverworldPos(gate.spawnX, gate.spawnZ);
    sound.playScan();
    this.pushCallout(`FAST TRAVEL → ${gate.shortName.toUpperCase()}`, 'cyan', 2.0);
    this.emitHUD();
  }

  private findNearestPrompt(): {
    label: string | null;
    kind: OverworldHUDState['promptKind'];
    action?: () => void;
  } {
    // 1. Hero Rescues (highest priority & excitement!)
    for (const r of this.rescues) {
      if (r.rescued) continue;
      if (Math.hypot(this.playerPos.x - r.x, this.playerPos.z - r.z) < 4.8) {
        return {
          label: `${r.prompt} (${r.callsign})`,
          kind: 'hero',
          action: () => {
            r.rescued = true;
            r.doorMesh.rotation.y = Math.PI * 0.62;
            r.doorMesh.position.x = -1.2;
            r.beaconMat.color.setHex(0x334155);
            if (r.rig) {
              r.rig.group.parent?.remove(r.rig.group);
              r.rig = null;
            }
            const added = saveStore.rescueHero(r.heroId);
            this.saveSnap = saveStore.getState();
            sound.playHeroUnlock();
            this.pushCallout(
              added ? `${r.callsign} JOINED YOUR PACK!` : `${r.callsign} ALREADY RESCUED`,
              'emerald',
              3.4
            );
            this.emitHUD();
          },
        };
      }
    }

    // 2. Supply Caches
    for (const c of this.caches) {
      if (c.looted) continue;
      if (Math.hypot(this.playerPos.x - c.x, this.playerPos.z - c.z) < 3.8) {
        return {
          label: 'SCAVENGE CACHE (+15 SUP / +5 MUT)',
          kind: 'cache',
          action: () => {
            c.looted = true;
            c.glowMat.color.setHex(0x334155);
            c.mesh.scale.setScalar(0.86);
            saveStore.addSupplies(15);
            saveStore.addMutagen(5);
            this.saveSnap = saveStore.getState();
            sound.playScan();
            this.pushCallout('+15 SUPPLIES • +5 MUTAGEN', 'emerald', 2.2);
            this.emitHUD();
          },
        };
      }
    }

    // 3. Haven Creek Garage entrance
    if (Math.hypot(this.playerPos.x - GARAGE_POS.x, this.playerPos.z - (GARAGE_POS.z - 4.6)) < 5.6) {
      return {
        label: 'ENTER HAVEN GARAGE',
        kind: 'garage',
        action: () => {
          sound.playGateUnlock();
          saveStore.setOverworldPos(0, 47);
          this.callbacks.onEnterGarage();
        },
      };
    }

    // 4. Signposts
    for (const sp of SIGNPOST_SPOTS) {
      if (Math.hypot(this.playerPos.x - sp.x, this.playerPos.z - sp.z) < 4.2) {
        return {
          label: 'FAST TRAVEL SIGNPOST',
          kind: 'signpost',
          action: () => {
            sound.playClick();
            this.signpostOpen = !this.signpostOpen;
            this.emitHUD();
          },
        };
      }
    }

    // 5. Stronghold Gates
    for (const g of this.gates) {
      if (Math.hypot(this.playerPos.x - g.x, this.playerPos.z - g.z) < 6.0) {
        if (!g.unlocked) {
          return {
            label: `${g.shortName.toUpperCase()} (LOCKED)`,
            kind: 'locked',
          };
        }
        return {
          label: `INFILTRATE ${g.shortName.toUpperCase()}`,
          kind: 'stronghold',
          action: () => {
            sound.playGoCode();
            saveStore.setOverworldPos(g.spawnX, g.spawnZ);
            this.callbacks.onEnterStronghold(g.levelId);
          },
        };
      }
    }

    return { label: null, kind: null };
  }

  private findNearestStraggler(): StragglerRuntime | null {
    for (const st of this.stragglers) {
      if (!st.alive) continue;
      if (Math.hypot(this.playerPos.x - st.x, this.playerPos.z - st.z) < 3.4) {
        return st;
      }
    }
    return null;
  }

  public actionInteract(): void {
    const p = this.findNearestPrompt();
    if (p.action) {
      p.action();
    } else {
      sound.playClick();
    }
  }

  public actionBite(): void {
    const st = this.findNearestStraggler();
    if (!st) return;
    st.alive = false;
    st.rig.group.visible = false;
    this.fpsViewmodel.triggerBite();
    saveStore.addBioFeed(1);
    saveStore.addSupplies(10);
    this.saveSnap = saveStore.getState();
    sound.playBite();
    this.pushCallout('+1 FRESH MEAT • +10 SUPPLIES', 'gold', 2.4);
    this.emitHUD();
  }

  public update(dt: number, input: InputState): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0.0001), 0.05);
    this.elapsed += step;

    if (this.signpostOpen) {
      this.lighting.update(step, this.playerPos);
      this.cameraRig.update(step, this.playerPos, 'scout', 'stand', Boolean(input.touchMode), this.isGrounded);
      return;
    }

    if (Math.abs(input.cameraDeltaX) > 0.0001 || Math.abs(input.cameraDeltaY) > 0.0001) {
      this.cameraRig.applyLookDelta(input.cameraDeltaX, input.cameraDeltaY, {
        isTouch: Boolean(input.touchMode),
        dt: step,
      });
      this.fpsViewmodel.addLookSway(input.cameraDeltaX, input.cameraDeltaY);
    }

    const moveMag = Math.hypot(input.moveX, input.moveY);
    const isSprinting = (this.sprintToggle || input.sprintHeld) && moveMag > 0.15 && !this.crouchToggle;
    const moveSpeed = this.crouchToggle ? 4.4 : isSprinting ? 10.6 : 7.4;

    if (moveMag > 0.04) {
      const yaw = this.cameraRig.getForwardYaw();
      const fx = Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = Math.sin(yaw);
      const mx = rx * input.moveX + fx * input.moveY;
      const mz = rz * input.moveX + fz * input.moveY;
      const len = Math.hypot(mx, mz) || 1;
      const nx = this.playerPos.x + (mx / len) * moveSpeed * step;
      const nz = this.playerPos.z + (mz / len) * moveSpeed * step;
      this.resolveMovement(nx, nz);
    }

    // Simple vertical hop physics
    if (!this.isGrounded || this.playerVelY > 0) {
      this.playerVelY -= 16.5 * step;
      this.playerPos.y += this.playerVelY * step;
      if (this.playerPos.y <= 0) {
        this.playerPos.y = 0;
        if (this.playerVelY < -3) this.cameraRig.triggerLandingDip(Math.abs(this.playerVelY));
        this.playerVelY = 0;
        this.isGrounded = true;
      }
    }

    const posture = this.crouchToggle ? 'crouch' : isSprinting ? 'sprint' : 'stand';
    this.cameraRig.update(step, this.playerPos, 'scout', posture, Boolean(input.touchMode), this.isGrounded);
    if (this.cameraRig.didStepThisFrame()) {
      sound.playFootstep(isSprinting);
    }

    this.fpsViewmodel.setStealthState(0, true, false);
    this.fpsViewmodel.update(step, moveMag * moveSpeed, this.crouchToggle, false, isSprinting);

    // Subtle river shimmer + spark blink
    if (this.waterMesh) {
      const mat = this.waterMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.34 + Math.sin(this.elapsed * 1.8) * 0.1;
    }
    for (let i = 0; i < this.sparkMeshes.length; i++) {
      this.sparkMeshes[i].visible = Math.sin(this.elapsed * 14 + i * 3.1) > 0.35;
    }

    // Animate trapped Heroes & campfire stragglers
    for (const r of this.rescues) {
      if (r.rig) r.rig.update(step, 0, 'idle', this.elapsed + r.phase);
    }
    for (const st of this.stragglers) {
      if (st.alive) st.rig.update(step, 0, 'idle', this.elapsed + st.phase);
    }

    this.lighting.update(step, this.playerPos);
    this.lighting.updateCampfirePool(this.campfireSources, this.playerPos);

    if (this.activeCallout) {
      this.activeCallout.timer -= step;
      if (this.activeCallout.timer <= 0) this.activeCallout = null;
    }

    this.posSaveAccum += step;
    if (this.posSaveAccum >= 2.0) {
      this.posSaveAccum = 0;
      saveStore.setOverworldPos(this.playerPos.x, this.playerPos.z);
    }

    this.hudEmitAccum += step;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHUD();
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    if (Math.floor(this.elapsed * 30) % 2 === 0) {
      renderer.shadowMap.needsUpdate = true;
    }
    this.fpsViewmodel.setVisible(true);
    renderer.autoClear = false;
    renderer.clear();
    renderer.render(this.scene, this.cameraRig.camera);
    this.fpsViewmodel.render(renderer);
    renderer.autoClear = true;
  }

  private computeBearing(tx: number, tz: number): { bearing: number; dist: number } {
    const dx = tx - this.playerPos.x;
    const dz = tz - this.playerPos.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const worldAngle = Math.atan2(dx, -dz);
    let rel = worldAngle - this.cameraRig.getForwardYaw();
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    return { bearing: rel, dist };
  }

  public getHUDState(): OverworldHUDState {
    const prompt = this.findNearestPrompt();
    const canBite = this.findNearestStraggler() !== null;
    const compassPips: OverworldCompassPip[] = [];
    const worldMarkers: OverworldWorldMarker[] = [];

    const pushMarker = (
      id: string,
      label: string,
      sublabel: string,
      kind: OverworldWorldMarker['kind'],
      x: number,
      y: number,
      z: number,
      color: string,
      maxDist: number
    ): void => {
      const dist = Math.round(Math.hypot(x - this.playerPos.x, z - this.playerPos.z));
      if (dist > maxDist || dist < 3) return;
      this.tmpTarget.set(x, y, z);
      const proj = this.cameraRig.worldToScreen(this.tmpTarget);
      if (!proj.visible || proj.x < 0.06 || proj.x > 0.94 || proj.y < 0.18 || proj.y > 0.84) return;
      worldMarkers.push({ id, label, sublabel, kind, color, screenX: proj.x, screenY: proj.y, distanceM: dist });
    };

    // Garage pip & marker
    const gBear = this.computeBearing(GARAGE_POS.x, GARAGE_POS.z - 4);
    compassPips.push({ id: 'garage', label: 'BASE', kind: 'garage', bearing: gBear.bearing, distanceM: gBear.dist, color: '#4ade80' });
    pushMarker('garage', 'HAVEN GARAGE', 'BASE', 'garage', GARAGE_POS.x, 4.4, GARAGE_POS.z - 4, '#4ade80', 60);

    for (const g of this.gates) {
      const b = this.computeBearing(g.x, g.z);
      const color = g.cleared ? '#4ade80' : g.unlocked ? '#f59e0b' : '#ef4444';
      if (g.unlocked) {
        compassPips.push({
          id: g.levelId,
          label: g.shortName.toUpperCase(),
          kind: 'stronghold',
          bearing: b.bearing,
          distanceM: b.dist,
          color,
          locked: false,
          cleared: g.cleared,
        });
      }
      if (g.unlocked || b.dist < 28) {
        pushMarker(g.levelId, g.shortName.toUpperCase(), g.cleared ? 'CLEARED' : g.unlocked ? 'RAID' : 'LOCKED', 'stronghold', g.x, 5.8, g.z - 2, color, 60);
      }
    }

    for (const r of this.rescues) {
      if (r.rescued) continue;
      const col = ZOMBIE_CLASSES[r.heroId].color;
      const b = this.computeBearing(r.x, r.z);
      compassPips.push({ id: `hero_${r.heroId}`, label: r.callsign, kind: 'hero', bearing: b.bearing, distanceM: b.dist, color: col });
      pushMarker(`hero_${r.heroId}`, r.callsign, r.landmark.toUpperCase(), 'hero', r.x, 3.2, r.z, col, 55);
    }

    for (const sp of SIGNPOST_SPOTS) {
      const b = this.computeBearing(sp.x, sp.z);
      if (b.dist < 38) {
        compassPips.push({ id: sp.id, label: 'TRAVEL', kind: 'signpost', bearing: b.bearing, distanceM: b.dist, color: '#fbbf24' });
      }
      pushMarker(sp.id, 'SIGNPOST', 'FAST TRAVEL', 'signpost', sp.x, 3.3, sp.z, '#fbbf24', 24);
    }

    const signpostDestinations: OverworldSignpostDest[] = [
      { id: 'garage', label: 'Haven Creek Garage', sublabel: 'Base • Hero Lab • Workbench', kind: 'garage', unlocked: true, cleared: false },
      ...this.gates.map((g) => ({
        id: g.levelId,
        label: g.shortName,
        sublabel: g.cleared ? 'Cleared Stronghold' : g.unlocked ? 'Active Target' : 'Locked Sector',
        kind: 'stronghold' as const,
        unlocked: g.unlocked,
        cleared: g.cleared,
      })),
    ];

    const selectedHeroes = this.saveSnap.selectedHeroes
      .slice(0, MAX_HERO_DEPLOY_SOLO)
      .filter((id) => this.saveSnap.heroes[id]?.unlocked)
      .map((id) => ({
        id,
        callsign: this.saveSnap.heroes[id].callsign,
        color: ZOMBIE_CLASSES[id].color,
      }));

    // Keep tmpVec referenced cleanly if needed later
    void this.tmpVec;

    return {
      zoneName: 'HAVEN VALLEY',
      playerYaw: this.cameraRig.getForwardYaw(),
      isCrouching: this.crouchToggle,
      isSprinting: this.sprintToggle,
      supplies: this.saveSnap.supplies,
      mutagen: this.saveSnap.mutagen,
      bioFeed: this.saveSnap.bioFeed,
      selectedHeroes,
      promptLabel: prompt.label,
      promptKind: prompt.kind,
      canBite,
      callout: this.activeCallout ? { id: this.activeCallout.id, text: this.activeCallout.text, tone: this.activeCallout.tone } : null,
      compassPips,
      worldMarkers,
      signpostOpen: this.signpostOpen,
      signpostDestinations,
    };
  }

  private emitHUD(): void {
    this.callbacks.onHUDUpdate(this.getHUDState());
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    sound.setRainAmbience(false);
    sound.setTensionLevel(0);
    saveStore.setOverworldPos(this.playerPos.x, this.playerPos.z);

    this.worldGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
    this.lighting.dispose();
    this.fpsViewmodel.dispose();
  }
}
