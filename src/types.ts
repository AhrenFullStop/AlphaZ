// Shared immutable contracts for ALPHA Z — all subsystems build against this file.

export type ZombieClass = 'shambler' | 'runner' | 'brute' | 'crawler' | 'screamer';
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
  tagline: string;
  role: string;
  quirk: string;
  color: string;
  hexColor: number;
  maxHp: number;
  speed: number;
  damage: number;
  upkeep: number;
  evolveMutagenCost: number;
  canBreakWalls: boolean;
  canCrawlVents: boolean;
  canScreamLure: boolean;
}

export interface AlphaUpgradeSpec {
  id: string;
  name: string;
  description: string;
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
    | 'vehicle';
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
  /** Whether initially locked (can be unlocked by Crawler or broken by Brute if wooden) */
  locked?: boolean;
  /** Optional label shown when scanned */
  tagLabel?: string;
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
  subtitle: string;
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
  briefingLine: string;
  alphaComment: string;
  radioAftermath: string;
  playerSpawn: Vec2;
  stagingZones: StagingZoneDef[];
  obstacles: ObstacleDef[];
  guards: GuardDef[];
}

export interface HordeCounts {
  shambler: number;
  runner: number;
  brute: number;
  crawler: number;
  screamer: number;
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
  gainedShamblers: number;
  gainedCrawlers: number;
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
  sabotageLabel: string;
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
  moveY: number; // -1..1 (forward is -1 or +1 normalized: forward = +1)
  crouchHeld: boolean;
  scanHeld: boolean;
  cameraDeltaX: number;
  cameraDeltaY: number;
}
