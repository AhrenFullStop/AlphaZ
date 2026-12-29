// Shared runtime entity contracts & WebGL disposal helper for LevelSession and extracted systems.

import * as THREE from 'three';
import type { FlashlightConeHandle } from '../../render/lighting';
import type {
  AnimatedRig,
  BuildingInteriorHandle,
  ObstacleMeshHandle,
} from '../../render/models';
import type {
  BuildingInteriorDef,
  CoopPingKind,
  GoCode,
  GuardDef,
  HeroMood,
  HordeCounts,
  LevelDef,
  MissionHUDState,
  ObstacleDef,
  Vec2,
  WeaponId,
  ZombieClass,
} from '../../types';

export interface MissionResultPayload {
  level: LevelDef;
  deployed: HordeCounts;
  surviving: HordeCounts;
  victory: boolean;
  retreated: boolean;
  durationSec: number;
  humansBitten: number;
  civiliansTurned: number;
  humansShot: number;
  crawlersCreatedFromBlast: number;
  bonusSuppliesLooted: number;
  spottedDuringScout: boolean;
  alarmTriggered: boolean;
  nemesisBitten?: boolean;
  nemesisEscaped?: boolean;
  heroKills?: Partial<Record<ZombieClass, number>>;
  bonusComboXp?: number;
  capturedTrait?: import('../../types').HeroTraitId;
  discoveredLogId?: string;
  baseJobSupplies?: number;
  baseJobMutagen?: number;
  masteryDelta?: import('../../types').MasteryTracks;
}

export interface LevelSessionCallbacks {
  onHUDUpdate: (hud: MissionHUDState) => void;
  onMissionComplete: (result: MissionResultPayload) => void;
  onOutpostCaptured?: (result: MissionResultPayload) => void;
  onWeaponStolen?: (weapon: WeaponId) => void;
  onCoopAction?: (kind: string, targetId: string, x: number, y: number, z: number, extra?: number) => void;
  onCoopPing?: (kind: CoopPingKind, x: number, y: number, z: number) => void;
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BuildingRuntime {
  def: BuildingInteriorDef;
  handle: BuildingInteriorHandle;
  currentRoofOpacity: number;
}

export interface ObstacleRuntime {
  def: ObstacleDef;
  handle: ObstacleMeshHandle;
  aabb: AABB;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  isOpen: boolean;
  powered: boolean;
  generatorActive: boolean;
  alarmActive: boolean;
  fuseTimer: number;
  spotlightCone: FlashlightConeHandle | null;
  sweepAngle: number;
  sweepSpeed: number;
  sweepCenter: number;
  towerDeckY: number;
  scanned?: boolean;
  cageOpened?: boolean;
  fireTimer?: number;
  hazardMeshes?: THREE.Object3D[];
  radioBeaconMeshes?: THREE.Object3D[];
  captiveSwayObj?: THREE.Object3D | null;
  oilFireObj?: THREE.Object3D | null;
}

export interface PlantedC4 {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  targetObstacleId?: string;
}

export interface ClimbState {
  goingUp: boolean;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  progress: number;
  duration: number;
  facingYaw: number;
}

export interface HumanEntity {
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
  rooftopBuildingId: string | null;
  patrolIndex: number;
  waitTimer: number;
  state: 'patrol' | 'investigate' | 'combat' | 'panic' | 'injured' | 'escaping' | 'infected' | 'dead';
  infectedDowned?: boolean;
  infectedIsCrawler?: boolean;
  bodyDiscovered?: boolean;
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
  path: Vec2[];
  pathIndex: number;
  pathTimer: number;
  lastPathGoal: Vec2 | null;
  activelySpottingAlpha?: boolean;
  radioCalloutTimer?: number;
  announcedFlank?: boolean;
  buddyMissingReported?: boolean;
  shieldBroken?: boolean;
  officerRadioTimer?: number;
  officerRadioCalled?: boolean;
  isRareTarget?: boolean;
  rareTargetTitle?: string;
  rareTargetTrait?: import('../../types').HeroTraitId;
  berserkTimer?: number;
  spottedTitleCard?: boolean;
}

export interface ZombieEntity {
  id: string;
  zClass: ZombieClass;
  callsign: string;
  goCode: GoCode;
  rig: AnimatedRig;
  pos: THREE.Vector3;
  velY: number;
  facingYaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  blastRadius: number;
  hunger: number;
  mood: HeroMood;
  ravenousUnlocked: boolean;
  level: 1 | 2 | 3 | 4 | 5;
  alive: boolean;
  active: boolean;
  orderTarget: THREE.Vector3 | null;
  targetObstacleId: string | null;
  attackCooldown: number;
  attackAnimTimer: number;
  frenzyTimer: number;
  fleeTimer: number;
  fleeFromPos: THREE.Vector3 | null;
  sabotageTimer: number;
  alarmAnnounced: boolean;
  detonated: boolean;
  aggroHumanId: string | null;
  convertedInRaid: boolean;
  isFeralAlly?: boolean;
  path: Vec2[];
  pathIndex: number;
  pathTimer: number;
  lastPathGoal: Vec2 | null;
}

export interface PreviewGhost {
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  startSec: number;
  endSec: number;
  zombieClass: ZombieClass;
  reached: boolean;
}

export interface VentFloodlight {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  cone: FlashlightConeHandle;
  active: boolean;
}

/** Cleanly disposes geometries & materials on an Object3D subtree (skipping shared textures safely). */
export function disposeObject3D(group: THREE.Object3D): void {
  const disposeMat = (m: THREE.Material) => m.dispose();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach(disposeMat);
    else if (mat) disposeMat(mat);
  });
}

export function clearObjectGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    disposeObject3D(child);
    group.remove(child);
  }
}
