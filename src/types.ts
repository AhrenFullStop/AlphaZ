// Shared immutable contracts for ALPHA Z — 3-class overhaul + explorable building interiors.

export type ZombieClass = 'normie' | 'crawler' | 'brute';
export type HumanArchetype = 'guard' | 'shotgunner' | 'sniper' | 'pyro' | 'nemesis_dale' | 'nemesis_mara';
export type WeaponId = 'none' | 'pistol' | 'shotgun';
export type GoCode = 'start' | 'A' | 'B';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export type AppScreen = 'main_menu' | 'lair_hub' | 'mission' | 'debrief';
export type LairTab = 'war_table' | 'mutagen_bench' | 'roster';
export type MissionPhase = 'scout' | 'blueprint' | 'raid' | 'tactical_pause' | 'go_cinematic' | 'victory' | 'defeat';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ZombieClassSpec {
  id: ZombieClass;
  name: string;
  shortTag: string;
  role: string;
  color: string;
  hexColor: number;
  maxHp: number;
  speed: number;
  damage: number;
  upkeep: number;
  evolveMutagenCost: number;
  canBreakWalls: boolean;
  canCrawlVents: boolean;
}

export interface AlphaUpgradeSpec {
  id: string;
  name: string;
  statTag: string;
  supplyCost: number;
  mutagenCost: number;
  requiresStrongholdId?: string;
  unlocksWeapon?: WeaponId;
  category: 'stealth' | 'body' | 'optics' | 'firearm';
}

export interface ObstacleDef {
  id: string;
  kind:
    | 'wall_concrete'
    | 'wall_wood_weak'
    | 'fence_chainlink'
    | 'gate'
    | 'vent'
    | 'hedge'
    | 'dumpster'
    | 'crate'
    | 'building'
    | 'watchtower'
    | 'generator'
    | 'propane'
    | 'vehicle'
    | 'desk'
    | 'locker'
    | 'supply_cache';
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY?: number;
  /** For generators: IDs of watchtowers/floodlights powered by this generator */
  powersIds?: string[];
  /** For gates: ID of nearby crawl vent/latch that unlocks it */
  linkedVentId?: string;
  /** Whether initially locked (can be unlocked by legless Crawler or broken if wooden) */
  locked?: boolean;
  /** Optional building ID if this obstacle is inside an enterable building */
  interiorOfBuildingId?: string;
  /** Optional short label */
  tagLabel?: string;
}

/**
 * Defines an enterable building with a roof cutaway that smoothly fades out
 * when Alpha Z steps inside (or enters Top-Down Blueprint / Tactical Pause).
 * Actual wall segments with doorways & interior props live in LevelDef.obstacles.
 */
export interface BuildingInteriorDef {
  id: string;
  label: string;
  /** Footprint bounds (world X/Z) used for floor slab, roof mesh, and player-inside detection */
  x: number;
  z: number;
  w: number;
  d: number;
  wallHeight: number;
  roofStyle: 'pitched' | 'flat_industrial';
  /** Warm interior lamp position inside the building */
  lampOffset?: Vec2;
}

export interface GuardDef {
  id: string;
  archetype: HumanArchetype;
  name?: string;
  patrol: Vec2[];
  /** Alternate patrol used if base enters ALERT after spotting Alpha Z scouting */
  alertPatrol?: Vec2[];
  visionRange: number;
  visionHalfAngleDeg: number;
  watchtowerId?: string;
  /** If guard patrols inside an enterable building */
  interiorOfBuildingId?: string;
}

export interface StagingZoneDef {
  id: string;
  label: string;
  x: number;
  z: number;
  facingX: number;
  facingZ: number;
}

export interface LevelDef {
  id: string;
  region: 1 | 2;
  regionName: string;
  order: number;
  name: string;
  shortName: string;
  isStragglerHunt?: boolean;
  soloFriendly: boolean;
  mapWidth: number;
  mapDepth: number;
  /** World map pin coordinates in percentage (0..100) for War Table UI */
  mapPin: { x: number; y: number };
  recommendedClasses: ZombieClass[];
  rewardSupplies: number;
  rewardMutagen: number;
  unlocksWeaponNote?: string;
  nemesisId?: 'dale' | 'mara';
  /** Crisp 1-line punchy flavor note */
  briefingLine: string;
  radioAftermath: string;
  playerSpawn: Vec2;
  stagingZones: StagingZoneDef[];
  buildings: BuildingInteriorDef[];
  obstacles: ObstacleDef[];
  guards: GuardDef[];
}

export interface HordeCounts {
  normie: number;
  crawler: number;
  brute: number;
}

export interface StrongholdRecord {
  cleared: boolean;
  bestGrade: 'S' | 'A' | 'B' | 'C' | null;
  soloCleared: boolean;
  zeroLossCleared: boolean;
  bestTimeSec: number | null;
}

export interface AdaptationState {
  classDeployCounts: HordeCounts;
  soloClears: number;
  activeCounters: string[];
  daleStatus: 'unmet' | 'escaped' | 'bitten';
  maraStatus: 'unmet' | 'active' | 'bitten';
}

export interface GameSettings {
  quality: GraphicsQuality;
  soundEnabled: boolean;
  autoSkipCinematics: boolean;
  invertCameraX: boolean;
}

export interface SaveState {
  version: number;
  supplies: number;
  mutagen: number;
  roster: HordeCounts;
  upgrades: string[];
  unlockedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  records: Record<string, StrongholdRecord>;
  adaptation: AdaptationState;
  settings: GameSettings;
  lastRadioTicker: string;
}

export interface BlueprintOrder {
  id: string;
  zombieClass: ZombieClass;
  count: number;
  stagingZoneId: string;
  targetPos: Vec2;
  targetObstacleId?: string;
  goCode: GoCode;
}

export interface ActiveBark {
  speaker: string;
  text: string;
  tone: 'alpha' | 'human' | 'nemesis' | 'alert';
  expiresAt: number;
}

export interface RaidSummary {
  levelId: string;
  levelName: string;
  victory: boolean;
  retreated: boolean;
  soloRun: boolean;
  durationSec: number;
  humansBitten: number;
  humansShot: number;
  crawlersCreatedFromBlast: number;
  zombiesLost: number;
  survivingSquad: HordeCounts;
  gainedNormies: number;
  gainedCrawlers: number;
  bonusSuppliesLooted: number;
  spottedDuringScout: boolean;
  suppliesEarned: number;
  mutagenEarned: number;
  upkeepPaid: number;
  unfedLost: number;
  grade: 'S' | 'A' | 'B' | 'C';
  badges: string[];
  alphaDebrief: string;
  radioHeadline: string;
  nemesisOutcome?: string;
  newlyUnlockedWeapon?: WeaponId;
}

export interface MissionHUDState {
  phase: MissionPhase;
  levelName: string;
  alphaHp: number;
  alphaMaxHp: number;
  suspicion: number; // 0..1
  baseAlerted: boolean;
  isCrouching: boolean;
  inShadow: boolean;
  insideBuildingLabel: string | null;
  humansRemaining: number;
  humansTotal: number;
  hordeAlive: HordeCounts;
  totalHordeAlive: number;
  stagedUnassigned: HordeCounts;
  orders: BlueprintOrder[];
  goACount: number;
  goBCount: number;
  goAFired: boolean;
  goBFired: boolean;
  canBite: boolean;
  canSabotage: boolean;
  sabotageKind: 'generator' | 'gate' | 'cache' | 'propane' | null;
  equippedWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
  ammo: number;
  maxAmmo: number;
  activeBark: ActiveBark | null;
  scoutedPercent: number;
  activeCounters: string[];
  slowMoActive: boolean;
  goCinematicLabel: string;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1
  crouchHeld: boolean;
  scanHeld: boolean;
  cameraDeltaX: number;
  cameraDeltaY: number;
}
