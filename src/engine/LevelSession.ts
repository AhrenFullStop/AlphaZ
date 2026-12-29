import * as THREE from 'three';
import {
  ZOMBIE_CLASSES,
  ZOMBIE_CLASS_ORDER,
  getHeroEffectiveStats,
  getHeroMood,
} from '../data/classes';
import {
  ALARM_TRIGGERED_BARKS,
  CIVILIAN_PANIC_BARKS,
  DALE_VANCE_BARKS,
  GUARD_ALERT_BARKS,
  GUARD_LURE_BARKS,
  GUARD_SUSPICIOUS_BARKS,
  MARA_KESS_BARKS,
  pickRandom,
} from '../data/dialogue';
import { sound } from '../render/audio';
import { triggerHaptic } from '../ui/haptics';
import { FpsViewmodel } from '../render/fpsViewmodel';
import { EffectsManager, FogOfWarGrid } from '../render/effects';
import {
  DynamicLightingRig,
  type CampfireLightSource,
  type FlashlightConeHandle,
  type SpotlightSource,
} from '../render/lighting';
import {
  createAlphaZMesh,
  createBiteReticle,
  createBuildingInteriorMesh,
  createC4Mesh,
  createCoopPartnerMesh,
  createHumanMesh,
  createObstacleMesh,
  createZombieMesh,
  type AnimatedRig,
  type BiteReticleHandle,
  type RigAnimState,
} from '../render/models';
import { createBlueprintGridTexture, createWetAsphaltTextures } from '../render/textures';
import { buildHeroBiomeLandmarks, buildStylizedPineForest } from '../render/props/landmarks';
import { WEATHER_PRESETS, getDefaultWeatherForBiome } from '../data/weather';
import { TAG_COMBOS } from '../data/combos';
import { RaidEventBus } from './events';
import {
  clearObjectGroup,
  type AABB,
  type BuildingRuntime,
  type ClimbState,
  type HumanEntity,
  type LevelSessionCallbacks,
  type MissionResultPayload,
  type ObstacleRuntime,
  type PlantedC4,
  type PreviewGhost,
  type VentFloodlight,
  type ZombieEntity,
} from './world/RaidWorld';
import { buildGeneratorPowerLines as buildPowerLinesHelper, buildPerimeterDropOutline as buildDropOutlineHelper } from './world/LevelBuilder';
import { findSnapObstacle as findSnapObstacleHelper, projectToPerimeterDrop as projectDropHelper } from './systems/BlueprintSystem';
import { computeBlackoutVisionMult, findNearestActiveAlarm as findAlarmHelper, findNearestLivingHuman as findLivingHumanHelper } from './systems/GuardAISystem';
import { computeZombieSeparationVector, findBruteBreakableTarget as findBruteTargetHelper, findSabotageTarget as findSabTargetHelper } from './systems/SquadAISystem';
import {
  buildBlueprintHeroPins as buildBlueprintPinsHelper,
  buildDeployedHeroHUD as buildDeployedHeroHelper,
  buildRadarSnapshot as buildRadarHelper,
  buildWorldHeroTrackers as buildTrackersHelper,
  computeTutorialHint as computeTutorialHintHelper,
} from './systems/HudProjector';
export type { LevelSessionCallbacks, MissionResultPayload } from './world/RaidWorld';
import { getEffectiveWeaponSpec } from '../data/weapons';
import { getActiveTerritoryBuffs, RADIANT_EVENTS } from '../data/territory';
import { getBaseJobBonuses, getMasteryBonuses, HERO_TRAITS, VIRAL_STRAINS } from '../data/perks';
import { HERO_OVERDRIVE_META } from '../data/classes';
import { AlphaReflexSystem } from './systems/AlphaReflexSystem';
import { ReinforcementTruckSystem } from './systems/ReinforcementTruckSystem';
import { getEnemyArchetypeSpec } from '../data/enemies';
import { resolveActContext } from './systems/ActContextResolver';
import {
  computeMissPoint,
  evaluateRiotShieldBlock,
  findBestCrosshairTarget,
  type ShootObstacleCandidate,
  type ShootTarget,
} from './systems/WeaponSystem';
import type {
  ActiveBark,
  BlueprintOrder,
  CoopHUDInfo,
  CoopPingKind,
  DeployedHeroHUD,
  GoCode,
  GraphicsQuality,
  GuardDef,
  HeroMood,
  HeroTraitId,
  HordeCounts,
  HumanArchetype,
  InputState,
  InteractKind,
  LevelDef,
  MasteryTracks,
  MissionHUDState,
  MissionPhase,
  ObstacleDef,
  RadarSnapshot,
  SaveState,
  ScannedIntelPin,
  TacticalCallout,
  Vec2,
  WeaponId,
  WeatherTimeId,
  WorldHeroTrackerHUD,
  BlueprintHeroPinHUD,
  ZombieClass,
} from '../types';
import { CameraRig, type CameraPosture } from './CameraRig';
import {
  GUARD_FLANK_BARKS,
  GUARD_LIGHT_SABOTAGE_BARKS,
  GUARD_RADIO_CALLOUT_BARKS,
  GUARD_SEARCH_BARKS,
  RADIO_CALLOUT_DURATION,
  SquadBlackboard,
} from './GuardAI';
import { NavGrid } from './Pathfinding';

const CLASS_HEX: Record<ZombieClass, number> = {
  normie: 0x4ade80,
  crawler: 0x38bdf8,
  skittish: 0xa78bfa,
  brute: 0xf97316,
  kamikaze: 0xef4444,
};

function zeroHorde(): HordeCounts {
  return { normie: 0, crawler: 0, skittish: 0, brute: 0, kamikaze: 0 };
}

function cloneHorde(h: Partial<HordeCounts> | undefined): HordeCounts {
  return {
    normie: Math.max(0, Math.floor(h?.normie ?? 0)),
    crawler: Math.max(0, Math.floor(h?.crawler ?? 0)),
    skittish: Math.max(0, Math.floor(h?.skittish ?? 0)),
    brute: Math.max(0, Math.floor(h?.brute ?? 0)),
    kamikaze: Math.max(0, Math.floor(h?.kamikaze ?? 0)),
  };
}

function totalHorde(h: HordeCounts): number {
  return h.normie + h.crawler + h.skittish + h.brute + h.kamikaze;
}

function computeObstacleAABB(def: ObstacleDef): AABB {
  const rot = def.rotY ?? 0;
  const c = Math.abs(Math.cos(rot));
  const s = Math.abs(Math.sin(rot));
  const effW = def.kind === 'lamp_pole' ? 0.65 : def.w;
  const effD = def.kind === 'lamp_pole' ? 0.65 : def.d;
  const halfW = (effW * c + effD * s) * 0.5;
  const halfD = (effW * s + effD * c) * 0.5;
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

function segmentIntersectsAABB3D(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  box: AABB,
  maxY: number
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

  const yEnter = ay + (by - ay) * tMin;
  const yExit = ay + (by - ay) * tMax;
  return Math.min(yEnter, yExit) < maxY;
}

function resolveCircleAABB(pos: THREE.Vector3, radius: number, box: AABB): boolean {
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

function getArchetypeStats(archetype: HumanArchetype) {
  return getEnemyArchetypeSpec(archetype);
}

export class LevelSession {
  private readonly level: LevelDef;
  private readonly deployedSquad: HordeCounts;
  private readonly totalDeployedAtStart: number;
  private readonly save: SaveState;
  private readonly callbacks: LevelSessionCallbacks;
  public readonly events = new RaidEventBus();

  private readonly scene = new THREE.Scene();
  private readonly cameraRig: CameraRig;
  private readonly fpsViewmodel: FpsViewmodel;
  private readonly lighting: DynamicLightingRig;
  private readonly effects: EffectsManager;
  private fogOfWar: FogOfWarGrid;
  private navGrid!: NavGrid;

  // Scene groups
  private readonly envGroup = new THREE.Group();
  private readonly buildingGroup = new THREE.Group();
  private readonly obstacleGroup = new THREE.Group();
  private readonly entityGroup = new THREE.Group();
  private readonly perimeterGroup = new THREE.Group();
  private readonly powerLineGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();
  private readonly c4Group = new THREE.Group();

  private blueprintGridMesh: THREE.Mesh | null = null;
  private ventFloodlights: VentFloodlight[] = [];
  private biteReticle!: BiteReticleHandle;

  // Runtime world collections
  private buildings: BuildingRuntime[] = [];
  private obstacles: ObstacleRuntime[] = [];
  private humans: HumanEntity[] = [];
  private zombies: ZombieEntity[] = [];
  private plantedC4: PlantedC4[] = [];
  private orders: BlueprintOrder[] = [];
  private stagedUnassigned: HordeCounts;
  private orderCounter = 1;
  private scannedIds = new Set<string>();

  // Alpha Z state (MGSV snappy movement, crouch-dive, verticality!)
  private alphaRig!: AnimatedRig;
  private readonly alphaPos = new THREE.Vector3();
  private alphaVelY = 0;
  private ladderAutoCooldown = 0;
  private isAiming = false;
  private aimLocked = false;
  private aimHeadLocked = false;
  private aimLockTimer = 0;
  private aimLockThreshold = 0.11;
  private lastHitAngle: number | null = null;
  private lastHitTimer = 0;
  private hitMarkerTimer = 0;
  private hitMarkerHeadshot = false;
  private awarenessAngle: number | null = null;
  private awarenessLevel = 0;
  private heartbeatTimer = 0;
  private activeCallout: TacticalCallout | null = null;
  private calloutTimer = 0;
  private calloutSeq = 0;
  private commandBeaconPos: THREE.Vector3 | null = null;
  private commandBeaconTimer = 0;
  private aimAssistActive = false;
  private lastTouchMode = false;
  private outpostCaptured = false;
  private risenRecruitsCount = 0;
  private captureSaved = false;
  private readonly sniperLasers = new Map<string, THREE.Line>();
  private alphaFacingYaw = Math.PI;
  private alphaHp = 100;
  private alphaMaxHp = 100;
  private alphaAttackTimer = 0;
  private alphaShootCooldown = 0;
  private alphaLureCooldown = 0;
  private hitstopTimer = 0;

  // Movement posture state (NEVER fought by joystick!)
  private crouchToggle = true;
  private proneToggle = false;
  private sprintToggle = false;
  private isCrouching = true;
  private isProne = false;
  private isLensActive = false;
  private aimOrderSlot: 'A' | 'B' | null = null;
  private aimOrderLabel = '';
  private aimOrderPos: THREE.Vector3 | null = null;
  private aimOrderHumanId: string | null = null;
  private aimOrderObstacleId: string | null = null;
  private isSprinting = false;
  private lastMoveMag = 0;
  private diveTimer = 0;
  private diveDirX = 0;
  private diveDirZ = -1;
  private climbState: ClimbState | null = null;
  private hasLootedArmoryOnce = false;

  private scanHeld = false;
  private inShadow = true;
  private insideBuildingLabel: string | null = null;
  private globalSuspicion = 0;

  // Upgrades, Ability Gates, Weapons & C4
  private readonly hasQuietStride: boolean;
  private readonly hasRapidClotting: boolean;
  private readonly hasTacticalOptics: boolean;
  private readonly weakSpeedMult: number;
  private biteUnlocked: boolean;
  private lureUnlocked: boolean;
  private scanUnlocked: boolean;
  private radarUnlocked: boolean;
  private c4Unlocked: boolean;
  private readonly unlockedWeapons: WeaponId[];
  private equippedWeapon: WeaponId;
  private ammoByWeapon: Record<Exclude<WeaponId, 'none'>, number> = {
    pistol: 4,
    shotgun: 2,
    syringe: 2,
    crossbow: 3,
    flare: 2,
  };
  private readonly maxAmmoByWeapon: Record<Exclude<WeaponId, 'none'>, number> = {
    pistol: 5,
    shotgun: 3,
    syringe: 3,
    crossbow: 4,
    flare: 3,
  };
  private readonly squadBoard = new SquadBlackboard();
  private alphaIllumination = 0.25;
  private pauseRouteSlot: 'all' | 'A' | 'B' = 'all';
  private craneWatchingSlot: 'A' | 'B' | null = null;
  private buddyCheckAccum = 0;
  private c4Available = 0;
  private renderFrameCount = 0;
  private escapeBeaconMesh: THREE.Mesh | null = null;
  private escapeBeaconRing: THREE.Mesh | null = null;
  private escapeTriggered = false;
  private bioFeedEarned = 0;
  private heroKills: Record<ZombieClass, number> = {
    normie: 0,
    crawler: 0,
    skittish: 0,
    brute: 0,
    kamikaze: 0,
  };

  // Co-Op 2P runtime state (driven by CoopManager + PurrNet Cheetah when active)
  private coopActive = false;
  private coopIsHost = true;
  private partnerRig: AnimatedRig | null = null;
  private partnerRingMesh: THREE.Mesh | null = null;
  private readonly partnerPos = new THREE.Vector3(1.8, 0, 28);
  private partnerYaw = Math.PI;
  private partnerHp = 100;
  private partnerMaxHp = 100;
  private partnerDowned = false;
  private partnerDownedTimer = 0;
  private partnerCrouching = true;
  private partnerConnected = false;
  private partnerCallsign = 'PARTNER';
  private localDowned = false;
  private localDownedTimer = 0;
  private coopHudOverride: CoopHUDInfo | null = null;
  private coopPingMesh: THREE.Mesh | null = null;
  private coopPingPos: THREE.Vector3 | null = null;
  private coopPingTimer = 0;

  // Layer-2 adaptation flags
  private readonly activeCounters: string[];
  private readonly counterSteelBraces: boolean;
  private readonly counterVentLights: boolean;
  private readonly counterExtraShotguns: boolean;
  private readonly counterDoublePatrols: boolean;

  // Mission state & telemetry
  private phase: MissionPhase = 'scout';
  private baseAlerted = false;
  private alarmTriggered = false;
  private spottedDuringScout = false;
  private goAFired = false;
  private goBFired = false;
  private goCinematicLabel = '';
  private missionElapsedSec = 0;
  private animTime = 0;
  private humansTotal = 0;
  private humansBitten = 0;
  private civiliansTurned = 0;
  private humansShot = 0;
  private crawlersCreatedFromBlast = 0;
  private bonusSuppliesLooted = 0;
  private nemesisBitten = false;
  private nemesisEscaped = false;
  private victoryDelayTimer = -1;
  private completed = false;
  private disposed = false;
  private warmupGroup: THREE.Group | null = null;
  private activeWeather: WeatherTimeId = 'blackout_night';

  // v11.0 AAA Sandbox Systems
  private alphaReflex: AlphaReflexSystem;
  private reinforcementTruck: ReinforcementTruckSystem | null = null;
  private territoryBuffs = getActiveTerritoryBuffs({});
  private baseJobBonuses: ReturnType<typeof getBaseJobBonuses> = {
    revealAlarms: false,
    bonusSupplies: 0,
    bonusMutagen: 0,
    bonusC4: 0,
    bonusAmmo: 0,
    reflexChargeMult: 1.0,
    assigned: [],
  };
  private masteryBonuses = { stealthMult: 1, headshotMult: 1, heroStatMult: 1 };
  private perks = new Set<string>();
  private isOneLifeMod = false;
  private isZeroAlarmMod = false;
  private overdriveChargeA = 0;
  private overdriveChargeB = 0;
  private chainTakedownTimer = 0;
  private sporeCloakTimer = 0;
  private bossTitleCard: MissionHUDState['bossTitleCard'] = null;
  private bossTitleTimer = 0;
  private comicBurst: MissionHUDState['comicBurst'] = null;
  private comicBurstTimer = 0;
  private burstSeq = 1;
  private capturedTrait: HeroTraitId | undefined = undefined;
  private discoveredLogId: string | undefined = undefined;
  private masteryDelta: MasteryTracks = { predator: 0, marksman: 0, packAlpha: 0 };

  // v9.0 Blackout Panic & 2-Zombie Tag-Team Combos
  private blackoutActive = false;
  private lastBlackoutTime = -99;
  private lastBreachTime = -99;
  private lastLureTime = -99;
  private bonusComboXp = 0;
  private comboSeq = 1;
  private comboBannerTimer = 0;
  private activeComboBanner: { id: number; title: string; subtitle: string; color: string } | null = null;
  private readonly comboCooldowns = new Map<string, number>();

  // Dry comedy bark toast
  private activeBark: ActiveBark | null = null;
  private barkCooldown = 0;

  // Blueprint 3s preview simulation
  private previewTimer = 0;
  private previewGhosts: PreviewGhost[] = [];

  // Reusable scratch containers
  private readonly spotlightScratch: SpotlightSource[] = [];
  private readonly campfireScratch: CampfireLightSource[] = [];
  private readonly focusScratch = new THREE.Vector3();
  private readonly pinWorldScratch = new THREE.Vector3();

  constructor(
    level: LevelDef,
    deployedSquad: HordeCounts,
    save: SaveState,
    callbacks: LevelSessionCallbacks
  ) {
    this.level = level;
    this.deployedSquad = level.forceSoloStart ? zeroHorde() : cloneHorde(deployedSquad);
    this.totalDeployedAtStart = totalHorde(this.deployedSquad);
    this.save = save;
    this.callbacks = callbacks;
    this.stagedUnassigned = cloneHorde(this.deployedSquad);

    // v11.0 AAA Sandbox Buffs, Perks, Mastery & Modifiers
    this.territoryBuffs = getActiveTerritoryBuffs(save.records ?? {});
    this.baseJobBonuses = getBaseJobBonuses(save.heroes, save.selectedHeroes ?? []);
    this.masteryBonuses = getMasteryBonuses(save.mastery ?? { predator: 0, marksman: 0, packAlpha: 0 });
    this.perks = new Set(save.perks ?? []);
    this.isOneLifeMod = Boolean(save.activeModifiers?.includes('one_life'));
    this.isZeroAlarmMod = Boolean(save.activeModifiers?.includes('ironman_no_alarm'));

    this.alphaReflex = new AlphaReflexSystem({
      startGauge: this.perks.has('alpha_dominance') ? 85 : 60,
      maxDurationSec: this.perks.has('alpha_dominance') ? 4.0 : 3.0,
      chargeMult: (this.perks.has('alpha_dominance') ? 1.4 : 1.0) * this.baseJobBonuses.reflexChargeMult,
    });

    // Upgrades, Weak-Start Stats, Gradual Ability Gates & Weapons
    this.hasQuietStride = save.upgrades.includes('quiet_stride');
    this.hasRapidClotting = save.upgrades.includes('rapid_clotting');
    this.hasTacticalOptics = save.upgrades.includes('tactical_optics');
    this.weakSpeedMult = level.weakSpeedMult ?? 1.0;
    const baseMaxHp = level.weakStartHp ?? (this.hasRapidClotting ? 135 : 100);
    this.alphaMaxHp = this.isOneLifeMod ? 35 : baseMaxHp;
    this.alphaHp = this.alphaMaxHp;

    this.biteUnlocked = Boolean(save.unlockedFeatures.bite);
    this.lureUnlocked = Boolean(save.unlockedFeatures.lure);
    this.scanUnlocked = Boolean(save.unlockedFeatures.scan);
    this.radarUnlocked = Boolean(save.unlockedFeatures.radar);
    this.c4Unlocked = Boolean(save.unlockedFeatures.explosives || (level.startingC4 ?? 0) > 0);

    this.unlockedWeapons =
      save.unlockedWeapons.length > 0 ? [...save.unlockedWeapons] : ['none'];
    this.equippedWeapon = this.unlockedWeapons.includes(save.equippedWeapon)
      ? save.equippedWeapon
      : 'none';

    // Layer-2 counters
    this.activeCounters = [...save.adaptation.activeCounters];
    this.counterSteelBraces = this.activeCounters.includes('Steel Braces');
    this.counterVentLights = this.activeCounters.includes('Vent Lights');
    this.counterExtraShotguns = this.activeCounters.includes('Extra Shotguns');
    this.counterDoublePatrols = this.activeCounters.includes('Double Patrols');

    this.scene.add(
      this.envGroup,
      this.buildingGroup,
      this.obstacleGroup,
      this.entityGroup,
      this.perimeterGroup,
      this.powerLineGroup,
      this.previewGroup,
      this.c4Group
    );

    const aspect =
      typeof window !== 'undefined' && window.innerHeight > 0
        ? window.innerWidth / window.innerHeight
        : 16 / 9;
    this.cameraRig = new CameraRig(aspect, level.mapWidth, level.mapDepth);
    this.fpsViewmodel = new FpsViewmodel(aspect);
    this.fpsViewmodel.setWeapon(this.equippedWeapon, true);
    this.lighting = new DynamicLightingRig(this.scene, save.settings.quality);
    this.lighting.applyBiomeTheme(this.level.biomeTheme);
    const activeWeather: WeatherTimeId =
      save.activeModifiers?.includes('total_blackout')
        ? 'blackout_night'
        : (save.selectedWeather ?? level.defaultWeather ?? getDefaultWeatherForBiome(level.biomeTheme));
    this.activeWeather = activeWeather;
    this.lighting.applyWeatherPreset(this.activeWeather);
    this.effects = new EffectsManager(this.scene);
    this.fogOfWar = new FogOfWarGrid(this.scene, level.mapWidth, level.mapDepth, 1.5);

    this.buildStaticEnvironment();
    this.buildPerimeterDropOutline();
    this.resetWorldEntities(true);

    sound.setEnabled(save.settings.soundEnabled);
    sound.setRainAmbience((WEATHER_PRESETS[this.activeWeather]?.rainOpacity ?? 0) > 0.1);

    this.emitHUD();
  }

  // =========================================================================
  // Scene & World Construction
  // =========================================================================

  private buildStaticEnvironment(): void {
    const { mapWidth, mapDepth } = this.level;

    // 1. Rain-slick wet asphalt ground plane
    const asphalt = createWetAsphaltTextures();
    const mapTex = asphalt.map.clone();
    const roughTex = asphalt.roughnessMap.clone();
    const normalTex = asphalt.normalMap.clone();
    const repX = Math.max(2, mapWidth / 14);
    const repZ = Math.max(2, mapDepth / 14);
    mapTex.repeat.set(repX, repZ);
    roughTex.repeat.set(repX, repZ);
    normalTex.repeat.set(repX, repZ);
    mapTex.needsUpdate = true;
    roughTex.needsUpdate = true;
    normalTex.needsUpdate = true;

    const biome = this.level.biomeTheme ?? 'lumberyard';
    const biomeGround: Record<string, { asphalt: number; lawn: number; pine1: number; pine2: number; curb: number }> = {
      detention: { asphalt: 0xd0dce8, lawn: 0x0b1620, pine1: 0x0d1f26, pine2: 0x132b33, curb: 0x334155 },
      lumberyard: { asphalt: 0xd8cfc4, lawn: 0x101c15, pine1: 0x10261b, pine2: 0x183827, curb: 0x3b352c },
      strip_mall: { asphalt: 0xd4cbe0, lawn: 0x151126, pine1: 0x191830, pine2: 0x222042, curb: 0x3c3452 },
      suburban: { asphalt: 0xd4dae3, lawn: 0x0f1f19, pine1: 0x0f251e, pine2: 0x16342b, curb: 0x324052 },
      substation: { asphalt: 0xc2d5e8, lawn: 0x0b1524, pine1: 0x0d1d2e, pine2: 0x132a40, curb: 0x2b3e55 },
      industrial: { asphalt: 0xd6c3b6, lawn: 0x1a1512, pine1: 0x1c1b16, pine2: 0x27251d, curb: 0x42352c },
    };
    const pal = biomeGround[biome] ?? biomeGround.lumberyard;

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: pal.asphalt,
      map: mapTex,
      roughnessMap: roughTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 1.0,
      metalness: biome === 'strip_mall' || biome === 'substation' ? 0.24 : 0.16,
      envMapIntensity: 1.25,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(mapWidth + 2, mapDepth + 2), asphaltMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    if (this.level.escapeZone) {
      const ez = this.level.escapeZone;
      const pillarMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.escapeBeaconMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(ez.radius * 0.42, ez.radius * 0.56, 12, 20, 1, true),
        pillarMat
      );
      this.escapeBeaconMesh.position.set(ez.x, 6.0, ez.z);
      this.envGroup.add(this.escapeBeaconMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.escapeBeaconRing = new THREE.Mesh(
        new THREE.RingGeometry(ez.radius * 0.82, ez.radius * 0.96, 36),
        ringMat
      );
      this.escapeBeaconRing.rotation.x = -Math.PI / 2;
      this.escapeBeaconRing.position.set(ez.x, 0.1, ez.z);
      this.envGroup.add(this.escapeBeaconRing);
    }

    // 2. Outer perimeter terrain matching biome palette
    const lawnMat = new THREE.MeshStandardMaterial({
      color: pal.lawn,
      roughness: 0.95,
      metalness: 0.02,
    });
    const lawn = new THREE.Mesh(
      new THREE.PlaneGeometry(mapWidth + 115, mapDepth + 115),
      lawnMat
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.04;
    lawn.receiveShadow = true;
    this.envGroup.add(lawn);

    // Perimeter curb & nocturnal pines framing the block
    const curbMat = new THREE.MeshStandardMaterial({ color: pal.curb, roughness: 0.85 });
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

    // Multi-tier stylized pine forest + Firewatch mountain ridge silhouettes + Hero Biome Landmarks
    buildStylizedPineForest(
      this.envGroup,
      mapWidth,
      mapDepth,
      this.level.compoundBounds,
      this.activeWeather
    );
    buildHeroBiomeLandmarks(this.envGroup, biome, this.level);

    // Faded yellow highway approach dashes & white checkpoint stop-bar
    const paintYellowMat = new THREE.MeshBasicMaterial({
      color: 0xd9a22b,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const paintWhiteMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const stopZ = this.level.compoundBounds.maxZ + 2.2;
    const stopBar = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.42), paintWhiteMat);
    stopBar.rotation.x = -Math.PI / 2;
    stopBar.position.set(0, 0.025, stopZ);
    this.envGroup.add(stopBar);

    const dashGeo = new THREE.PlaneGeometry(0.24, 2.2);
    for (let dz = stopZ + 2.8; dz < halfD - 1.5; dz += 4.2) {
      const dash = new THREE.Mesh(dashGeo, paintYellowMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.022, dz);
      this.envGroup.add(dash);
    }

    // 3. Blueprint tactical grid plane
    const gridTex = createBlueprintGridTexture().clone();
    gridTex.repeat.set(Math.max(4, mapWidth / 6), Math.max(4, mapDepth / 6));
    gridTex.needsUpdate = true;

    const gridMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.blueprintGridMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(mapWidth + 2, mapDepth + 2),
      gridMat
    );
    this.blueprintGridMesh.rotation.x = -Math.PI / 2;
    this.blueprintGridMesh.position.y = 0.04;
    this.blueprintGridMesh.visible = false;
    this.envGroup.add(this.blueprintGridMesh);

    this.buildBiomePerimeterLandmarks(biome, halfW, halfD);

    // Pre-allocate armored reinforcement truck hidden until alarm (ZERO PointLights -> programsDelta === 0)
    const truckBlocked =
      this.territoryBuffs.trucksBlockedAtHq ||
      Boolean(this.level.isPrologueEscape || this.level.isStragglerHunt);
    this.reinforcementTruck = new ReinforcementTruckSystem(
      this.envGroup,
      mapDepth,
      this.level.compoundBounds.maxZ,
      truckBlocked
    );
  }

  /**
   * Static perimeter landmarks giving each outpost biome an unmistakable silhouette
   * (zero extra PointLights; preserves shader program invariance & nav clearance).
   */
  private buildBiomePerimeterLandmarks(biome: string, halfW: number, halfD: number): void {
    const b = this.level.compoundBounds;
    if (biome === 'strip_mall') {
      // Glowing neon magenta & cyan storefront fascia bars + parking lot lines outside the compound
      const pink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
      const cyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const fasciaBase = new THREE.MeshStandardMaterial({ color: 0x1e1936, roughness: 0.7 });
      for (const sx of [-1, 1]) {
        const sign = new THREE.Group();
        sign.position.set(sx * (b.maxX + 9), 0, -4);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 6.2, 24), fasciaBase);
        wall.position.y = 3.1;
        const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.42, 22), sx < 0 ? pink : cyan);
        bar1.position.set(-sx * 1.15, 5.2, 0);
        const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.24, 18), sx < 0 ? cyan : pink);
        bar2.position.set(-sx * 1.15, 4.3, 0);
        sign.add(wall, bar1, bar2);
        this.envGroup.add(sign);
      }
      // Crisp parking stall stripes on outer south apron
      const stallMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.32, depthWrite: false });
      for (let x = -18; x <= 18; x += 3.6) {
        if (Math.abs(x) < 4.5) continue;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 4.2), stallMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(x, 0.025, Math.min(halfD - 3, b.maxZ + 6.5));
        this.envGroup.add(stripe);
      }
    } else if (biome === 'substation') {
      // Tall lattice transmission pylons with glowing cyan insulator rings framing the perimeter
      const steel = new THREE.MeshStandardMaterial({ color: 0x3b4d63, metalness: 0.65, roughness: 0.45 });
      const glow = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const spots: Array<[number, number]> = [
        [-b.maxX - 9, -b.maxZ + 4],
        [b.maxX + 9, -b.maxZ + 4],
        [-b.maxX - 8, b.maxZ - 6],
        [b.maxX + 8, b.maxZ - 6],
      ];
      for (const [px, pz] of spots) {
        const pylon = new THREE.Group();
        pylon.position.set(px, 0, pz);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.95, 16, 4), steel);
        mast.position.y = 8;
        const arm1 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 0.35), steel);
        arm1.position.y = 11.5;
        const arm2 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.3, 0.3), steel);
        arm2.position.y = 14.2;
        pylon.add(mast, arm1, arm2);
        for (const ox of [-2.8, 2.8]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.08, 6, 12), glow);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(ox, 10.9, 0);
          pylon.add(ring);
        }
        this.envGroup.add(pylon);
      }
    } else if (biome === 'lumberyard') {
      // Stacked cedar timber log piles outside the perimeter
      const bark = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.94 });
      const cut = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.88 });
      for (const [px, pz, ry] of [
        [-b.maxX - 6.5, 4, 0.08],
        [b.maxX + 6.5, -2, -0.05],
        [-14, b.minZ - 6.5, 1.54],
      ]) {
        const pile = new THREE.Group();
        pile.position.set(px, 0, pz);
        pile.rotation.y = ry;
        for (let row = 0; row < 3; row++) {
          const count = 4 - row;
          for (let i = 0; i < count; i++) {
            const log = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 5.2, 7), [bark, cut, cut]);
            log.rotation.x = Math.PI / 2;
            log.position.set((i - (count - 1) * 0.5) * 0.72, 0.35 + row * 0.58, 0);
            pile.add(log);
          }
        }
        this.envGroup.add(pile);
      }
    } else if (biome === 'suburban') {
      // Trimmed residential hedges & warm amber porch-post lanterns outside perimeter
      const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x163628, roughness: 0.92 });
      const postMat = new THREE.MeshStandardMaterial({ color: 0x2a241f, roughness: 0.82 });
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      for (const sx of [-1, 1]) {
        const hedge = new THREE.Mesh(new THREE.BoxGeometry(10, 1.5, 1.4), hedgeMat);
        hedge.position.set(sx * (b.maxX + 6), 0.75, 12);
        this.envGroup.add(hedge);
        for (const pz of [-6, 12]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.24), postMat);
          post.position.set(sx * (b.maxX + 3.8), 1.6, pz);
          const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.42), bulbMat);
          lantern.position.set(sx * (b.maxX + 3.8), 3.3, pz);
          this.envGroup.add(post, lantern);
        }
      }
    } else if (biome === 'industrial') {
      // Stacked weathered shipping containers + rail spur flanking the compound
      const rust = new THREE.MeshStandardMaterial({ color: 0x7c3420, roughness: 0.86, metalness: 0.28 });
      const teal = new THREE.MeshStandardMaterial({ color: 0x224b59, roughness: 0.82, metalness: 0.32 });
      const ochre = new THREE.MeshStandardMaterial({ color: 0x7c5a1e, roughness: 0.84, metalness: 0.25 });
      const mats = [rust, teal, ochre];
      let idx = 0;
      for (const sx of [-1, 1]) {
        for (const cz of [-10, 6]) {
          const c1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 7.6), mats[idx++ % mats.length]);
          c1.position.set(sx * (b.maxX + 6.5), 1.35, cz);
          this.envGroup.add(c1);
          if (cz < 0) {
            const c2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 7.6), mats[idx++ % mats.length]);
            c2.position.set(sx * (b.maxX + 6.5), 4.08, cz + 0.3);
            this.envGroup.add(c2);
          }
        }
      }
      const railMat = new THREE.MeshStandardMaterial({ color: 0x5b6472, metalness: 0.72, roughness: 0.4 });
      for (const rz of [b.minZ - 5.2, b.minZ - 6.7]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.14, 0.14), railMat);
        rail.position.set(0, 0.08, rz);
        this.envGroup.add(rail);
      }
    } else if (biome === 'detention') {
      // Hazard yellow/black chevron blocks & tall steel floodlight stanchions
      const yellow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.4 });
      const headGlow = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
      for (const sx of [-1, 1]) {
        const chev = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.45, 0.45), yellow);
        chev.position.set(sx * 7.8, 0.35, Math.min(halfD - 2, b.maxZ + 3.2));
        this.envGroup.add(chev);
        for (const pz of [b.minZ - 4.5, b.maxZ + 4.5]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 10.5, 6), dark);
          pole.position.set(sx * (b.maxX + 4.2), 5.25, pz);
          const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.65), headGlow);
          head.position.set(sx * (b.maxX + 4.2), 10.6, pz);
          this.envGroup.add(pole, head);
        }
      }
    }
  }

  /**
   * Subtle glowing Clash-of-Clans 360-degree drop-zone border around compoundBounds,
   * visible during Blueprint mode so players immediately see they can drop squads anywhere outside!
   */
  private buildPerimeterDropOutline(): void {
    buildDropOutlineHelper(this.perimeterGroup, this.level);
  }

  private clearGroup(group: THREE.Group): void {
    clearObjectGroup(group);
  }

  private resetWorldEntities(resetFog: boolean): void {
    this.clearGroup(this.buildingGroup);
    this.clearGroup(this.obstacleGroup);
    this.clearGroup(this.entityGroup);
    this.clearGroup(this.powerLineGroup);
    this.clearGroup(this.c4Group);
    this.clearPreviewGhosts();
    this.effects.clearBlueprintArrows();

    this.buildings = [];
    this.obstacles = [];
    this.humans = [];
    this.zombies = [];
    this.plantedC4 = [];
    this.ventFloodlights = [];

    // Telemetry & posture reset
    this.baseAlerted = false;
    this.alarmTriggered = false;
    this.spottedDuringScout = false;
    // In solo runs with 0 deployed squad, mark Go-Codes fired so [A]/[B] act immediately as RALLY/CHARGE for converted zombies!
    const isSoloStart = this.totalDeployedAtStart === 0;
    this.goAFired = isSoloStart;
    this.goBFired = isSoloStart;
    this.goCinematicLabel = '';
    this.missionElapsedSec = 0;
    this.humansBitten = 0;
    this.civiliansTurned = 0;
    this.humansShot = 0;
    this.crawlersCreatedFromBlast = 0;
    this.bonusSuppliesLooted = 0;
    this.nemesisBitten = false;
    this.nemesisEscaped = false;
    this.victoryDelayTimer = -1;
    this.completed = false;
    this.globalSuspicion = 0;
    this.insideBuildingLabel = null;
    this.hitstopTimer = 0;
    this.crouchToggle = false;
    this.proneToggle = false;
    this.sprintToggle = false;
    this.isCrouching = false;
    this.isProne = false;
    this.isLensActive = false;
    this.aimOrderSlot = null;
    this.aimOrderLabel = '';
    this.aimOrderPos = null;
    this.aimOrderHumanId = null;
    this.aimOrderObstacleId = null;
    this.cameraRig.setLensMode(false);
    this.isSprinting = false;
    this.diveTimer = 0;
    for (const line of this.sniperLasers.values()) {
      this.entityGroup.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.sniperLasers.clear();
    this.outpostCaptured = false;
    this.isAiming = false;
    this.aimLocked = false;
    this.aimLockTimer = 0;
    this.lastHitAngle = null;
    this.lastHitTimer = 0;
    this.hitMarkerTimer = 0;
    this.hitMarkerHeadshot = false;
    this.awarenessAngle = null;
    this.awarenessLevel = 0;
    this.heartbeatTimer = 0;
    this.activeCallout = null;
    this.calloutTimer = 0;
    this.commandBeaconPos = null;
    this.commandBeaconTimer = 0;
    this.aimAssistActive = false;
    this.fpsViewmodel?.setWeapon(this.equippedWeapon, true);
    this.fpsViewmodel?.setAmmo(
      this.equippedWeapon === 'none' ? 0 : this.ammoByWeapon[this.equippedWeapon],
      this.equippedWeapon === 'none' ? 1 : this.maxAmmoByWeapon[this.equippedWeapon]
    );
    this.risenRecruitsCount = 0;
    this.captureSaved = false;
    this.escapeTriggered = false;
    this.bioFeedEarned = 0;
    this.heroKills = { normie: 0, crawler: 0, skittish: 0, brute: 0, kamikaze: 0 };
    this.localDowned = false;
    this.localDownedTimer = 0;
    this.coopPingTimer = 0;
    this.coopPingPos = null;
    if (this.coopPingMesh) this.coopPingMesh.visible = false;
    this.ladderAutoCooldown = 0;
    this.cameraRig.setAimMode(false);
    this.climbState = null;
    this.alphaVelY = 0;
    this.hasLootedArmoryOnce = false;
    this.activeBark = null;
    this.barkCooldown = 0;
    this.ammoByWeapon = { pistol: 4, shotgun: 2, syringe: 2, crossbow: 3, flare: 2 };
    this.squadBoard.reset();
    this.buddyCheckAccum = 0;
    this.craneWatchingSlot = null;
    this.pauseRouteSlot = 'all';
    if (this.equippedWeapon !== 'none') {
      this.fpsViewmodel?.setAmmo(
        this.ammoByWeapon[this.equippedWeapon],
        this.maxAmmoByWeapon[this.equippedWeapon]
      );
    }
    const bonusAmmo = this.territoryBuffs.bonusAmmo + this.baseJobBonuses.bonusAmmo;
    if (bonusAmmo > 0) {
      for (const wid of ['pistol', 'shotgun', 'syringe', 'crossbow', 'flare'] as const) {
        this.maxAmmoByWeapon[wid] += bonusAmmo;
        this.ammoByWeapon[wid] = Math.min(this.maxAmmoByWeapon[wid], this.ammoByWeapon[wid] + bonusAmmo);
      }
      if (this.equippedWeapon !== 'none') {
        this.fpsViewmodel?.setAmmo(
          this.ammoByWeapon[this.equippedWeapon],
          this.maxAmmoByWeapon[this.equippedWeapon]
        );
      }
    }
    this.c4Available =
      (this.c4Unlocked ? Math.max(this.level.startingC4 ?? 0, this.save.c4Stock) : 0) +
      this.baseJobBonuses.bonusC4;
    if (this.c4Available > 0) this.c4Unlocked = true;

    this.reinforcementTruck?.reset();
    this.overdriveChargeA = 0;
    this.overdriveChargeB = 0;
    this.chainTakedownTimer = 0;
    this.sporeCloakTimer = 0;
    this.bossTitleCard = null;
    this.bossTitleTimer = 0;
    this.comicBurst = null;
    this.comicBurstTimer = 0;
    this.capturedTrait = undefined;
    this.discoveredLogId = undefined;
    this.masteryDelta = { predator: 0, marksman: 0, packAlpha: 0 };

    if (resetFog) {
      this.scannedIds.clear();
    }

    // 1. Enterable buildings (dissolving roofs + walkable flat rooftops!)
    for (const bDef of this.level.buildings ?? []) {
      const handle = createBuildingInteriorMesh(bDef);
      this.buildingGroup.add(handle.group);
      this.buildings.push({
        def: bDef,
        handle,
        currentRoofOpacity: 1,
      });
    }

    // 2. Modular obstacles (including campfires, alarms, armories, ladders)
    for (const def of this.level.obstacles) {
      const handle = createObstacleMesh(def);
      this.obstacleGroup.add(handle.group);

      const baseWoodHp = def.kind === 'wall_wood_weak' ? 105 : def.kind === 'crate' ? 65 : 9999;
      const maxHp =
        def.kind === 'wall_wood_weak' && this.counterSteelBraces
          ? Math.round(baseWoodHp * 1.65)
          : baseWoodHp;

      const towerH = Math.max(3.6, def.h);
      // Match watchtower ladder climbTargetY if a ladder leads onto this tower
      let towerDeckY = towerH * 0.62 + 0.1;
      if (def.kind === 'watchtower') {
        const linkedLadder = this.level.obstacles.find(
          (o) =>
            o.kind === 'ladder' &&
            o.climbTopPos &&
            Math.hypot(o.climbTopPos.x - def.x, o.climbTopPos.z - def.z) < Math.max(def.w, def.d)
        );
        if (linkedLadder?.climbTargetY) {
          towerDeckY = linkedLadder.climbTargetY;
        }
      }

      let spotlightCone: FlashlightConeHandle | null = null;
      const sweepCenter = Math.atan2(-def.x, -def.z);

      if (def.kind === 'watchtower' && handle.spotlightPivot) {
        spotlightCone = this.lighting.createFlashlightCone(14.5, 22, 0xffe08a, {
          verticalScale: 0.42,
          maxBeamAngleDeg: 14,
          opacity: 0.14,
        });
        spotlightCone.mesh.position.set(0, 0, Math.max(2.0, def.d) * 0.44 + 0.18);
        spotlightCone.mesh.rotation.x = 0.42;
        handle.spotlightPivot.add(spotlightCone.mesh);
        handle.spotlightPivot.rotation.y = sweepCenter;
      }

      const hazardMeshes: THREE.Object3D[] = [];
      const radioBeaconMeshes: THREE.Object3D[] = [];
      let captiveSwayObj: THREE.Object3D | null = null;
      let oilFireObj: THREE.Object3D | null = null;
      handle.group.traverse((child) => {
        if (child.userData?.hazardBlink) hazardMeshes.push(child);
        if (child.userData?.radioBeacon) radioBeaconMeshes.push(child);
        if (child.userData?.captiveSway) captiveSwayObj = child;
        if (child.userData?.oilFireGroup) oilFireObj = child;
      });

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
        alarmActive: def.kind === 'alarm_post',
        fuseTimer: 0,
        spotlightCone,
        sweepAngle: sweepCenter,
        sweepSpeed: 0.55 + (this.obstacles.length % 3) * 0.12,
        sweepCenter,
        towerDeckY,
        cageOpened: false,
        fireTimer: 0,
        hazardMeshes,
        radioBeaconMeshes,
        captiveSwayObj,
        oilFireObj,
      });
    }

    // Build A* NavGrid directly against live obstacle states!
    this.navGrid = new NavGrid(this.level.mapWidth, this.level.mapDepth, this.obstacles);

    this.buildGeneratorPowerLines();

    // Layer-2 Counter: 'Vent Lights'
    if (this.counterVentLights) {
      const ventObs = this.obstacles.find((o) => o.def.kind === 'vent');
      if (ventObs) {
        const lightPos = new THREE.Vector3(ventObs.def.x, 5.2, ventObs.def.z);
        const cone = this.lighting.createFlashlightCone(6.5, 28, 0xfef08a, {
          verticalScale: 0.72,
          maxBeamAngleDeg: 18,
          opacity: 0.13,
        });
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

    // 3. Build Alpha Z + Far Cry 3 Bite Reticle
    this.alphaRig = createAlphaZMesh();
    this.alphaRig.setWeapon?.(this.equippedWeapon);
    this.alphaPos.set(this.level.playerSpawn.x, 0, this.level.playerSpawn.z);
    this.alphaFacingYaw = Math.PI;
    this.alphaHp = this.alphaMaxHp;
    this.alphaRig.group.position.copy(this.alphaPos);
    this.alphaRig.group.rotation.y = this.alphaFacingYaw;
    this.alphaRig.update(0.016, 0, 'idle', 0);
    this.entityGroup.add(this.alphaRig.group);

    this.biteReticle = createBiteReticle();
    this.entityGroup.add(this.biteReticle.group);

    const camColliders: THREE.Object3D[] = [];
    for (const obs of this.obstacles) {
      if (obs.def.kind === 'wall_concrete' || obs.def.kind === 'wall_wood_weak' || obs.def.kind === 'watchtower') {
        camColliders.push(obs.handle.group);
      }
    }
    this.cameraRig.setCollisionObjects(camColliders);
    this.cameraRig.snapToPlayer(this.alphaPos, 0, false);

    // 4. Build Human Defenders & Campfire Civilians (+ Layer-2 injections)
    const guardDefs: GuardDef[] = this.level.guards.map((g) => ({ ...g }));

    if (this.counterSteelBraces && this.level.order >= 3) {
      const weakWall = this.obstacles.find((o) => o.def.kind === 'wall_wood_weak');
      if (weakWall) {
        const inwardX = weakWall.def.x + (weakWall.def.x < 0 ? 3.2 : -3.2);
        guardDefs.push({
          id: 'adapt_shotgunner_brace',
          archetype: 'shotgunner',
          name: 'Reinforced Shotgunner',
          patrol: [
            { x: inwardX, z: weakWall.def.z - 2.2 },
            { x: inwardX, z: weakWall.def.z + 2.2 },
          ],
          visionRange: 9.5,
          visionHalfAngleDeg: 35,
        });
      }
    }

    if (this.counterExtraShotguns && this.level.order >= 3) {
      guardDefs.push({
        id: 'adapt_extra_shotgunner',
        archetype: 'shotgunner',
        name: 'Reserve Shotgunner',
        patrol: [
          { x: -4.0, z: 3.5 },
          { x: 4.0, z: 3.5 },
        ],
        visionRange: 9.8,
        visionHalfAngleDeg: 36,
      });
    }

    if (
      this.level.id === 'r2_s6_civic_hq' &&
      this.save.adaptation.daleStatus === 'escaped'
    ) {
      guardDefs.push({
        id: 'civ_nemesis_dale_return',
        archetype: 'nemesis_dale',
        name: 'Capt. Dale Vance (Armored)',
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

    // Radiant Event 3rd-Faction Scavenger Raiders (fight BOTH military & zombies!)
    const activeEvent = this.save.activeRadiantEvent;
    if (
      activeEvent &&
      RADIANT_EVENTS[activeEvent]?.spawnsRaiders &&
      this.save.activeConvoyLevelId === this.level.id &&
      !this.level.isPrologueEscape &&
      !this.level.isStragglerHunt
    ) {
      const b = this.level.compoundBounds;
      guardDefs.push(
        {
          id: 'radiant_raider_w',
          archetype: 'raider',
          name: 'Scavenger Raider',
          patrol: [
            { x: b.minX + 3.5, z: b.maxZ - 5.5 },
            { x: b.minX + 10.5, z: b.maxZ - 8.5 },
          ],
          visionRange: 13.5,
          visionHalfAngleDeg: 38,
        },
        {
          id: 'radiant_raider_e',
          archetype: 'raider',
          name: 'Bio-Hunter Raider',
          patrol: [
            { x: b.maxX - 3.5, z: b.maxZ - 5.5 },
            { x: b.maxX - 10.5, z: b.maxZ - 8.5 },
          ],
          visionRange: 13.5,
          visionHalfAngleDeg: 38,
        }
      );
    }

    for (const gDef of guardDefs) {
      this.spawnHuman(gDef);
    }

    // Tag Named Rare Field Target (golden aura + Borderlands Boss Card + captures rareTrait!)
    if (this.level.rareTargetName) {
      const candidate =
        this.humans.find((h) => h.def.archetype === 'nemesis_dale' || h.def.archetype === 'nemesis_mara') ??
        this.humans.find((h) => h.def.archetype === 'officer') ??
        this.humans.find((h) => h.def.archetype !== 'civilian' && h.def.archetype !== 'raider');
      if (candidate) {
        candidate.isRareTarget = true;
        candidate.name = this.level.rareTargetName;
        candidate.rareTargetTitle = this.level.rareTargetTitle ?? 'RARE SPECIMEN';
        candidate.rareTargetTrait = this.level.rareTargetTrait;
        candidate.maxHp = Math.round(candidate.maxHp * 1.25);
        candidate.hp = candidate.maxHp;
        candidate.rig.setHighlighted?.(0xfacc15);
      }
    }

    // Territory Domino (Grid Tap) or Blackout Modifier dims watchtowers & outer lamps (intensity=0, zero light changes!)
    const totalBlackout = Boolean(this.save.activeModifiers?.includes('total_blackout'));
    if (totalBlackout || this.territoryBuffs.towersDimmed) {
      for (const obs of this.obstacles) {
        if (obs.def.kind === 'lamp_pole' && totalBlackout) {
          obs.powered = false;
          obs.spotlightCone?.setVisible(false);
        } else if (obs.def.kind === 'watchtower' && (totalBlackout || this.territoryBuffs.towersDimmed)) {
          obs.powered = false;
          obs.spotlightCone?.setVisible(false);
        }
      }
      if (totalBlackout) {
        this.blackoutActive = true;
        this.lighting.setBlackout(true);
      }
    }

    this.humansTotal = this.humans.length;

    // 5. Fog of War reveal around spawn & outer 360 perimeter (+ Territory / Radio Dish Base Job bonuses!)
    if (resetFog) {
      if (this.fogOfWar.getScoutedPercent() > 0) {
        this.fogOfWar.dispose();
        this.fogOfWar = new FogOfWarGrid(this.scene, this.level.mapWidth, this.level.mapDepth, 1.5);
      }
      this.fogOfWar.revealCircle(this.level.playerSpawn.x, this.level.playerSpawn.z, 14.0);
      const b = this.level.compoundBounds;
      this.fogOfWar.revealCircle(b.minX - 2, b.maxZ + 2, 10);
      this.fogOfWar.revealCircle(b.maxX + 2, b.maxZ + 2, 10);
      if (this.territoryBuffs.extraFogReveal) {
        this.fogOfWar.revealCircle((b.minX + b.maxX) * 0.5, (b.minZ + b.maxZ) * 0.5, 18);
      }
      if (this.baseJobBonuses.revealAlarms) {
        for (const obs of this.obstacles) {
          if (obs.def.kind === 'alarm_post') {
            obs.scanned = true;
            this.fogOfWar.revealCircle(obs.def.x, obs.def.z, 9.0);
          }
        }
      }
    }
    this.fogOfWar.setVisible(false);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
    this.perimeterGroup.visible = false;

    // Record any intel immediately visible from spawn
    this.recordScannedIntel(15);

    if (this.level.nemesisId === 'dale') {
      this.triggerBark('CAPT. DALE VANCE', DALE_VANCE_BARKS.intro, 'nemesis', 4.6);
    } else if (this.level.nemesisId === 'mara') {
      this.triggerBark('MAJ. MARA KESS', MARA_KESS_BARKS.finale, 'nemesis', 4.8);
    } else {
      this.triggerBark('ALPHA Z', this.level.briefingLine, 'alpha', 4.4);
    }
  }

  private buildGeneratorPowerLines(): void {
    buildPowerLinesHelper(this.powerLineGroup, this.obstacles, this.hasTacticalOptics);
  }

  private spawnHuman(def: GuardDef): HumanEntity {
    const rig = createHumanMesh(def.archetype);
    const stats = getArchetypeStats(def.archetype);
    const startPt = def.patrol[0] ?? { x: 0, z: 0 };

    const weatherPreset = WEATHER_PRESETS[this.activeWeather] ?? WEATHER_PRESETS.blackout_night;
    const visionMult = (this.counterDoublePatrols ? 1.15 : 1.0) * weatherPreset.visionMult;
    const visionRange = Math.max(5.5, (def.visionRange || 10) * visionMult);
    const halfAngleDeg = def.visionHalfAngleDeg || 32;

    const coneColor =
      def.archetype === 'pyro'
        ? 0xf97316
        : def.archetype === 'nemesis_mara'
          ? 0xf59e0b
          : 0xfde047;
    const isElevatedHuman = Boolean(def.watchtowerId || def.rooftopBuildingId);
    const cone = this.lighting.createFlashlightCone(visionRange, halfAngleDeg, coneColor, {
      verticalScale: isElevatedHuman ? 0.32 : 0.20,
      maxBeamAngleDeg: isElevatedHuman ? 11 : 13,
      opacity: isElevatedHuman ? 0.12 : 0.14,
      groundOffsetY: isElevatedHuman ? null : -1.16,
    });
    cone.mesh.position.set(0, 1.25, 0.35);
    cone.mesh.rotation.x = isElevatedHuman ? 0.22 : 0.05;
    rig.group.add(cone.mesh);

    let yPos = 0;
    let inTower: string | null = null;
    let roofBldgId: string | null = null;

    if (def.watchtowerId) {
      const tower = this.obstacles.find((o) => o.def.id === def.watchtowerId);
      if (tower) {
        yPos = tower.towerDeckY;
        inTower = tower.def.id;
        cone.setVisible(false);
      }
    } else if (def.rooftopBuildingId) {
      const bldg = this.buildings.find((b) => b.def.id === def.rooftopBuildingId);
      if (bldg) {
        yPos = bldg.def.wallHeight;
        roofBldgId = bldg.def.id;
      }
    }

    if (def.archetype === 'civilian') {
      cone.setVisible(false);
    }

    const pos = new THREE.Vector3(startPt.x, yPos, startPt.z);
    let facingYaw = 0;
    if (def.campfireId) {
      const fire = this.obstacles.find((o) => o.def.id === def.campfireId);
      if (fire) {
        facingYaw = Math.atan2(fire.def.x - startPt.x, fire.def.z - startPt.z);
      }
    } else if (def.patrol.length > 1) {
      facingYaw = Math.atan2(def.patrol[1].x - startPt.x, def.patrol[1].z - startPt.z);
    } else {
      facingYaw = Math.atan2(-startPt.x, -startPt.z);
    }

    rig.group.position.copy(pos);
    rig.group.rotation.y = facingYaw;
    rig.setHealthBar?.(1, false);
    this.entityGroup.add(rig.group);

    const baseMaxHp = def.id === 'civ_nemesis_dale_return' ? 160 : stats.hp;
    const maxHp =
      def.archetype === 'heavy'
        ? Math.max(40, Math.round(baseMaxHp * this.territoryBuffs.heavyHpMult))
        : baseMaxHp;
    const fireInterval =
      def.archetype === 'shotgunner' && this.counterExtraShotguns
        ? stats.fireInterval * 0.88
        : stats.fireInterval;

    const entity: HumanEntity = {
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
      rooftopBuildingId: roofBldgId,
      patrolIndex: def.patrol.length > 1 ? 1 : 0,
      waitTimer: def.campfireId ? 2.5 : 0,
      state: 'patrol',
      investigatePos: null,
      investigateTimer: 0,
      fireCooldown: 0.4 + Math.random() * 0.4,
      attackAnimTimer: 0,
      suspicion: 0,
      visionRange,
      visionHalfAngleRad: THREE.MathUtils.degToRad(halfAngleDeg),
      speed: stats.speed * (this.counterDoublePatrols ? 1.08 : 1.0),
      damage: stats.damage,
      fireRange: stats.fireRange,
      fireInterval,
      injuredRing: null,
      slowTimer: 0,
      path: [],
      pathIndex: 0,
      pathTimer: Math.random() * 0.35,
      lastPathGoal: null,
    };

    this.humans.push(entity);
    return entity;
  }

  private spawnZombieUnit(
    zClass: ZombieClass,
    pos: THREE.Vector3,
    goCode: GoCode,
    target: THREE.Vector3 | null,
    targetObstacleId: string | null,
    active: boolean,
    convertedInRaid = false
  ): ZombieEntity {
    const spec = ZOMBIE_CLASSES[zClass];
    const heroState = this.save.heroes?.[zClass];
    const eff = heroState
      ? getHeroEffectiveStats(heroState)
      : {
          maxHp: spec.maxHp,
          speed: spec.speed,
          damage: spec.damage,
          blastRadius: spec.isKamikaze ? 5.2 : 0,
          mood: 'fed' as HeroMood,
          moodLabel: 'WELL-FED',
        };
    const rig = createZombieMesh(zClass, heroState?.equippedCosmetic ?? 'default');
    const traitSpec = heroState?.equippedTrait ? HERO_TRAITS[heroState.equippedTrait] : undefined;
    const strainSpec = heroState?.viralStrain ? VIRAL_STRAINS[heroState.viralStrain] : undefined;
    if (strainSpec && strainSpec.id !== 'standard') {
      rig.setStrainTint?.(strainSpec.hexColor);
    }
    const hm = this.masteryBonuses.heroStatMult;
    const effHp = Math.round(eff.maxHp * (traitSpec?.hpMult ?? 1.0) * hm);
    const effSpd = eff.speed * (traitSpec?.speedMult ?? 1.0) * (this.activeWeather !== 'golden_hour' && traitSpec?.id === 'night_owl' ? 1.08 : 1.0);
    const effDmg = Math.round(eff.damage * (traitSpec?.damageMult ?? 1.0) * hm);
    const spawnPos = pos.clone();

    let facingYaw = Math.PI;
    if (target) {
      facingYaw = Math.atan2(target.x - spawnPos.x, target.z - spawnPos.z);
    }

    rig.group.position.copy(spawnPos);
    rig.group.rotation.y = facingYaw;
    rig.group.visible = active;
    if (eff.mood === 'ravenous') {
      rig.setHighlighted?.(0xef4444);
    }
    this.entityGroup.add(rig.group);

    const z: ZombieEntity = {
      id: `z_${zClass}_${Math.random().toString(36).slice(2, 8)}`,
      zClass,
      callsign: heroState?.callsign ?? spec.defaultCallsign,
      goCode,
      rig,
      pos: spawnPos,
      velY: 0,
      facingYaw,
      hp: effHp,
      maxHp: effHp,
      speed: effSpd,
      damage: effDmg,
      blastRadius: eff.blastRadius,
      hunger: heroState?.hunger ?? 85,
      mood: eff.mood,
      ravenousUnlocked: Boolean(heroState?.ravenousUnlocked),
      level: heroState?.level ?? 1,
      alive: true,
      active,
      orderTarget: target ? target.clone() : null,
      targetObstacleId,
      attackCooldown: 0.25,
      attackAnimTimer: 0,
      frenzyTimer: 0,
      fleeTimer: 0,
      fleeFromPos: null,
      sabotageTimer: 0,
      alarmAnnounced: false,
      detonated: false,
      aggroHumanId: null,
      convertedInRaid,
      path: [],
      pathIndex: 0,
      pathTimer: Math.random() * 0.25,
      lastPathGoal: null,
    };

    this.zombies.push(z);
    return z;
  }

  // =========================================================================
  // Public Lifecycle & Camera/Graphics Methods
  // =========================================================================

  public resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
    this.fpsViewmodel.resize(width, height);
  }

  public setQuality(quality: GraphicsQuality): void {
    this.lighting.setQuality(quality);
  }

  /**
   * Bakes procedural nocturnal PMREM environment reflections and pre-compiles all
   * world, pooled FX, and viewmodel shaders before the first interactive frame.
   */
  public warmUp(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    const envTex = this.lighting.bakeEnvironment(renderer);
    this.fpsViewmodel.setEnvironment(envTex);

    const warmHuman = this.humans[0];
    if (warmHuman) warmHuman.rig.setHealthBar?.(0.5, true);
    const warmOilFires = this.obstacles
      .map((o) => o.oilFireObj)
      .filter((obj): obj is THREE.Object3D => Boolean(obj))
      .map((obj) => ({ obj, prev: obj.visible }));
    for (const f of warmOilFires) f.obj.visible = true;

    // Pre-compile hero + feral normie meshes (kept hidden in scene so Three.js retains shader programs)
    if (!this.warmupGroup) {
      this.warmupGroup = new THREE.Group();
      this.warmupGroup.name = '__warmup_zombies__';
      const warmClasses = new Set<ZombieClass>([
        ...ZOMBIE_CLASS_ORDER.filter((c) => this.deployedSquad[c] > 0),
        'normie',
      ]);
      for (const cls of warmClasses) {
        const cosmetic = this.save.heroes?.[cls]?.equippedCosmetic ?? 'default';
        const rig = createZombieMesh(cls, cosmetic);
        rig.group.position.set(0, -50, 0);
        this.warmupGroup.add(rig.group);
      }
      this.scene.add(this.warmupGroup);
    }
    this.warmupGroup.visible = true;

    const prevBpGrid = this.blueprintGridMesh?.visible ?? false;
    const prevPerim = this.perimeterGroup.visible;
    const prevTruckVis = this.reinforcementTruck?.mesh.visible ?? false;
    this.fogOfWar.setVisible(true);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = true;
    this.perimeterGroup.visible = true;
    if (this.reinforcementTruck) this.reinforcementTruck.mesh.visible = true;

    this.effects.setWarmUpVisible(true);
    renderer.compile(this.scene, this.cameraRig.camera);
    this.fpsViewmodel.warmUp(renderer);
    this.effects.setWarmUpVisible(false);
    this.fogOfWar.setVisible(false);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = prevBpGrid;
    this.perimeterGroup.visible = prevPerim;
    if (this.reinforcementTruck) this.reinforcementTruck.mesh.visible = prevTruckVis;
    this.warmupGroup.visible = false;
    for (const f of warmOilFires) f.obj.visible = f.prev;
    if (warmHuman) warmHuman.rig.setHealthBar?.(1, false);

    renderer.shadowMap.needsUpdate = true;
    this.renderFrameCount = 0;
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    // Half-rate shadow updates eliminate unnecessary per-frame shadow stalls on mobile GPUs
    if ((this.renderFrameCount++ & 1) === 0) {
      renderer.shadowMap.needsUpdate = true;
    }
    const isFp = this.cameraRig.isFirstPersonActive(this.phase);
    this.alphaRig.group.visible = !isFp;
    this.fpsViewmodel.setVisible(isFp);
    if (isFp) {
      renderer.autoClear = false;
      renderer.clear();
      renderer.render(this.scene, this.cameraRig.camera);
      this.fpsViewmodel.render(renderer);
      renderer.autoClear = true;
    } else {
      renderer.render(this.scene, this.cameraRig.camera);
    }
  }

  public getPhase(): MissionPhase {
    return this.phase;
  }

  // =========================================================================
  // Blueprint Phase — Clash-of-Clans 360° Perimeter Drops & Intel Pin Targeting
  // =========================================================================

  public openBlueprint(): void {
    if (this.phase === 'raid' || this.phase === 'tactical_pause') {
      this.toggleTacticalPause();
      return;
    }
    if (this.phase !== 'scout') return;
    sound.playClick();
    this.phase = 'blueprint';
    this.scanHeld = false;
    this.isLensActive = false;
    this.cameraRig.setLensMode(false);
    this.clearObstacleHighlights();
    this.fogOfWar.setVisible(true);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = true;
    this.perimeterGroup.visible = true;
    this.cameraRig.setBlueprintCenter(0, 0);
    // Immediately populate Hero Avatars into Slot A / Slot B so the planning map is alive & interactive!
    if (this.orders.length === 0 && this.totalDeployedAtStart > 0) {
      this.autoPlan();
    } else {
      this.effects.setBlueprintArrows(this.orders);
      this.emitHUD();
    }
  }

  public setOrderSlot(orderId: string, slot: 'A' | 'B'): void {
    const ord = this.orders.find((o) => o.id === orderId);
    if (!ord || ord.goCode === slot) return;
    const other = this.orders.find((o) => o.id !== orderId && o.goCode === slot);
    if (other) {
      other.goCode = ord.goCode === 'B' ? 'B' : 'A';
    }
    ord.goCode = slot;
    sound.playClick();
    this.effects.setBlueprintArrows(this.orders);
    this.emitHUD();
  }

  public returnToScout(): void {
    if (this.phase !== 'blueprint') return;
    sound.playClick();
    this.phase = 'scout';
    this.clearPreviewGhosts();
    this.fogOfWar.setVisible(false);
    if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
    this.perimeterGroup.visible = false;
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

  private projectToPerimeterDrop(x: number, z: number): { dropPos: Vec2; wasInside: boolean } {
    return projectDropHelper(x, z, this.level);
  }

  public handleBlueprintTap(
    ndcX: number,
    ndcY: number,
    selection: {
      zombieClass: ZombieClass;
      goCode: GoCode;
      targetObstacleId?: string;
      targetPos?: Vec2;
    }
  ): void {
    if (this.phase !== 'blueprint') return;
    const hit = this.cameraRig.screenToGround(ndcX, ndcY);
    if (!hit) return;

    const halfW = this.level.mapWidth * 0.48;
    const halfD = this.level.mapDepth * 0.48;
    const tx = THREE.MathUtils.clamp(hit.x, -halfW, halfW);
    const tz = THREE.MathUtils.clamp(hit.z, -halfD, halfD);
    const { dropPos, wasInside } = this.projectToPerimeterDrop(tx, tz);
    const slot: 'A' | 'B' = selection.goCode === 'B' ? 'B' : 'A';

    // Direct interactive update of selected Hero Avatar on the map!
    const existingHeroOrder = this.orders.find((o) => o.zombieClass === selection.zombieClass);
    if (existingHeroOrder && (this.stagedUnassigned[selection.zombieClass] ?? 0) <= 0) {
      if (wasInside) {
        const snap = this.findSnapObstacle(tx, tz, selection.zombieClass);
        if (snap) {
          existingHeroOrder.targetPos = { x: snap.def.x, z: snap.def.z };
          existingHeroOrder.targetObstacleId = snap.def.id;
          existingHeroOrder.targetLabel =
            snap.def.tagLabel ?? snap.def.kind.replace(/_/g, ' ').toUpperCase();
        } else {
          existingHeroOrder.targetPos = { x: tx, z: tz };
          existingHeroOrder.targetObstacleId = undefined;
          existingHeroOrder.targetLabel = 'WAYPOINT';
        }
      } else {
        existingHeroOrder.dropPos = dropPos;
      }
      this.clearPreviewGhosts();
      sound.playClick();
      this.effects.spawnLureRipple(hit);
      this.effects.setBlueprintArrows(this.orders);
      this.emitHUD();
      return;
    }

    const avail = this.stagedUnassigned[selection.zombieClass];
    if (avail <= 0) return;

    let targetPos: Vec2;
    let targetObstacleId: string | undefined = selection.targetObstacleId;
    let targetLabel: string | undefined;

    if (selection.targetPos) {
      targetPos = { x: selection.targetPos.x, z: selection.targetPos.z };
      const obs = targetObstacleId
        ? this.obstacles.find((o) => o.def.id === targetObstacleId)
        : undefined;
      targetLabel = obs?.def.tagLabel;
    } else if (wasInside) {
      const snap = this.findSnapObstacle(tx, tz, selection.zombieClass);
      if (snap) {
        targetPos = { x: snap.def.x, z: snap.def.z };
        targetObstacleId = snap.def.id;
        targetLabel = snap.def.tagLabel;
      } else {
        targetPos = { x: tx, z: tz };
      }
    } else {
      const autoTarget = this.pickSmartEntryFromDrop(dropPos, selection.zombieClass);
      targetPos = autoTarget.pos;
      targetObstacleId = autoTarget.obstacleId;
      targetLabel = autoTarget.label;
    }

    this.orders.push({
      id: `ord_${this.orderCounter++}`,
      zombieClass: selection.zombieClass,
      count: 1,
      dropPos,
      targetPos,
      targetObstacleId,
      targetLabel,
      goCode: slot,
    });

    this.stagedUnassigned[selection.zombieClass] = Math.max(0, avail - 1);
    this.clearPreviewGhosts();
    sound.playClick();
    this.effects.setBlueprintArrows(this.orders);
    this.emitHUD();
  }

  public handleSelectIntelPin(
    pin: ScannedIntelPin,
    selection: { zombieClass: ZombieClass; goCode: GoCode }
  ): void {
    if (this.phase !== 'blueprint') return;
    if (this.orders.length === 0) return;

    let chosen = this.orders.find((o) => o.zombieClass === selection.zombieClass);
    if (!chosen) chosen = this.orders[this.orders.length - 1];
    if (!chosen) return;

    chosen.targetPos = { x: pin.x, z: pin.z };
    chosen.targetObstacleId = pin.id;
    chosen.targetLabel = pin.label;

    this.clearPreviewGhosts();
    sound.playClick();
    this.effects.setBlueprintArrows(this.orders);
    this.emitHUD();
  }

  private pickSmartEntryFromDrop(
    dropPos: Vec2,
    zClass: ZombieClass
  ): { pos: Vec2; obstacleId?: string; label?: string } {
    const preferredKinds: ObstacleDef['kind'][] =
      zClass === 'brute'
        ? ['wall_wood_weak', 'barrier', 'gate']
        : zClass === 'crawler'
          ? ['vent', 'gate']
          : zClass === 'skittish'
            ? ['generator', 'alarm_post', 'lamp_pole']
            : zClass === 'kamikaze'
              ? ['propane', 'wall_wood_weak', 'gate']
              : ['gate', 'wall_wood_weak', 'alarm_post'];

    let best: ObstacleRuntime | null = null;
    let bestScore = Infinity;

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      if (obs.def.kind === 'generator' && !obs.generatorActive) continue;
      if (obs.def.kind === 'alarm_post' && !obs.alarmActive) continue;
      const rank = preferredKinds.indexOf(obs.def.kind);
      if (rank === -1) continue;
      const d = Math.hypot(obs.def.x - dropPos.x, obs.def.z - dropPos.z);
      const score = d + rank * 9.0;
      if (score < bestScore) {
        bestScore = score;
        best = obs;
      }
    }

    if (best) {
      return {
        pos: { x: best.def.x, z: best.def.z },
        obstacleId: best.def.id,
        label: best.def.tagLabel,
      };
    }

    const b = this.level.compoundBounds;
    return {
      pos: {
        x: THREE.MathUtils.clamp(dropPos.x * 0.5, b.minX + 3, b.maxX - 3),
        z: THREE.MathUtils.clamp(dropPos.z * 0.5, b.minZ + 3, b.maxZ - 3),
      },
    };
  }

  private findSnapObstacle(x: number, z: number, zClass: ZombieClass): ObstacleRuntime | null {
    return findSnapObstacleHelper(x, z, zClass, this.obstacles);
  }

  public removeOrder(orderId: string): void {
    const idx = this.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) return;
    const [removed] = this.orders.splice(idx, 1);
    this.stagedUnassigned[removed.zombieClass] += removed.count;
    this.clearPreviewGhosts();
    sound.playClick();
    this.effects.setBlueprintArrows(this.orders);
    this.emitHUD();
  }

  /**
   * 360° Perimeter Auto-Plan for the 5-Hero Pack (max 2 Heroes):
   * Assigns each deployed specialist to its ideal compound entry & sabotage/breach target.
   */
  public autoPlan(): void {
    if (this.phase !== 'blueprint' && this.phase !== 'scout') return;

    this.clearPreviewGhosts();
    this.orders = [];
    this.stagedUnassigned = cloneHorde(this.deployedSquad);

    const gates = this.obstacles.filter((o) => o.def.kind === 'gate');
    const linkedVentIds = new Set(
      gates.map((g) => g.def.linkedVentId).filter((id): id is string => Boolean(id))
    );
    const vents = this.obstacles
      .filter((o) => o.def.kind === 'vent')
      .sort((a, b) => Number(linkedVentIds.has(b.def.id)) - Number(linkedVentIds.has(a.def.id)));
    const weakWalls = this.obstacles.filter(
      (o) => o.def.kind === 'wall_wood_weak' || o.def.kind === 'barrier'
    );
    const sabTargets = this.obstacles.filter(
      (o) =>
        (o.def.kind === 'generator' && o.generatorActive) ||
        (o.def.kind === 'alarm_post' && o.alarmActive) ||
        o.def.kind === 'lamp_pole'
    );
    const propanes = this.obstacles.filter((o) => o.def.kind === 'propane' && !o.destroyed);
    const primaryGate = gates[0];
    const b = this.level.compoundBounds;

    const dropNear = (tx: number, tz: number, offsetX = 0, offsetZ = 0): Vec2 => {
      const res = this.projectToPerimeterDrop(tx + offsetX, tz + offsetZ);
      const p = res.dropPos;
      if (Math.hypot(p.x - tx, p.z - tz) < 1.8) {
        const dx = tx - (b.minX + b.maxX) * 0.5;
        const dz = tz - (b.minZ + b.maxZ) * 0.5;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        return {
          x: THREE.MathUtils.clamp(tx + (dx / len) * 3.6, -this.level.mapWidth * 0.46, this.level.mapWidth * 0.46),
          z: THREE.MathUtils.clamp(tz + (dz / len) * 3.6, -this.level.mapDepth * 0.46, this.level.mapDepth * 0.46),
        };
      }
      return p;
    };

    const nextSlot = (): 'A' | 'B' => (this.orders.some((o) => o.goCode === 'A') ? 'B' : 'A');

    const pushOrder = (
      zClass: ZombieClass,
      count: number,
      dropPos: Vec2,
      targetPos: Vec2,
      targetObstacleId?: string,
      targetLabel?: string
    ) => {
      if (count <= 0) return;
      this.orders.push({
        id: `ord_${this.orderCounter++}`,
        zombieClass: zClass,
        count,
        dropPos,
        targetPos,
        targetObstacleId,
        targetLabel,
        goCode: nextSlot(),
      });
      this.stagedUnassigned[zClass] = Math.max(0, this.stagedUnassigned[zClass] - count);
    };

    if (this.stagedUnassigned.crawler > 0) {
      const v1 = vents[0] ?? primaryGate;
      const t1 = v1 ? { x: v1.def.x, z: v1.def.z } : { x: b.minX + 2, z: 0 };
      pushOrder('crawler', this.stagedUnassigned.crawler, dropNear(t1.x, t1.z), t1, v1?.def.id, v1?.def.tagLabel ?? 'VENT');
    }

    if (this.stagedUnassigned.skittish > 0) {
      const s1 = sabTargets[0] ?? primaryGate;
      const t1 = s1 ? { x: s1.def.x, z: s1.def.z } : { x: b.minX + 3, z: b.minZ + 3 };
      pushOrder('skittish', this.stagedUnassigned.skittish, dropNear(t1.x, t1.z), t1, s1?.def.id, s1?.def.tagLabel ?? 'POWER/LAMP');
    }

    if (this.stagedUnassigned.brute > 0) {
      const w1 = weakWalls[0] ?? primaryGate;
      const t1 = w1 ? { x: w1.def.x, z: w1.def.z } : { x: b.maxX - 2, z: 0 };
      pushOrder('brute', this.stagedUnassigned.brute, dropNear(t1.x, t1.z), t1, w1?.def.id, w1?.def.tagLabel ?? 'BREACH');
    }

    if (this.stagedUnassigned.kamikaze > 0) {
      const k1 = propanes[0] ?? weakWalls[0] ?? primaryGate;
      const t1 = k1
        ? { x: k1.def.x, z: k1.def.z }
        : { x: (b.minX + b.maxX) * 0.5, z: (b.minZ + b.maxZ) * 0.5 };
      pushOrder('kamikaze', this.stagedUnassigned.kamikaze, dropNear(t1.x, t1.z), t1, k1?.def.id, k1?.def.tagLabel ?? 'BLAST ZONE');
    }

    if (this.stagedUnassigned.normie > 0) {
      const mainObs = primaryGate ?? weakWalls[0];
      const mainPt: Vec2 = mainObs ? { x: mainObs.def.x, z: mainObs.def.z - 2.5 } : { x: 0, z: 0 };
      const southDrop: Vec2 = { x: mainPt.x, z: Math.min(this.level.mapDepth * 0.45, b.maxZ + 3.2) };
      pushOrder('normie', this.stagedUnassigned.normie, southDrop, mainPt, mainObs?.def.id, mainObs?.def.tagLabel ?? 'GATE');
    }

    sound.playClick();
    if (this.phase === 'blueprint') {
      this.effects.setBlueprintArrows(this.orders);
      this.triggerBark('ALPHA Z', 'Slots A & B plotted. Tap a Hero Avatar to aim or move drop.', 'alpha', 3.2);
    }
    this.emitHUD();
  }

  public previewBlueprint(): void {
    if (this.phase !== 'blueprint' || this.orders.length === 0) return;
    this.clearPreviewGhosts();
    sound.playScan();

    this.orders.forEach((ord, idx) => {
      const start = new THREE.Vector3(ord.dropPos.x, 0.7, ord.dropPos.z);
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
    this.perimeterGroup.visible = false;

    // Auto-stage any leftover unassigned deployed units right outside south perimeter
    if (totalHorde(this.stagedUnassigned) > 0) {
      const b = this.level.compoundBounds;
      const gate = this.obstacles.find((o) => o.def.kind === 'gate');
      const fallbackDrop: Vec2 = {
        x: gate ? gate.def.x : this.level.playerSpawn.x,
        z: Math.min(this.level.mapDepth * 0.46, b.maxZ + 3.0),
      };
      for (const cls of ZOMBIE_CLASS_ORDER) {
        const cnt = this.stagedUnassigned[cls];
        if (cnt <= 0) continue;
        this.orders.push({
          id: `ord_auto_${this.orderCounter++}`,
          zombieClass: cls,
          count: cnt,
          dropPos: fallbackDrop,
          targetPos: gate ? { x: gate.def.x, z: gate.def.z } : { x: 0, z: 0 },
          targetObstacleId: gate?.def.id,
          goCode: !this.orders.some((o) => o.goCode === 'A') ? 'A' : 'B',
        });
        this.stagedUnassigned[cls] = 0;
      }
    }

    let hasGoA = false;
    let hasGoB = false;

    for (const ord of this.orders) {
      if (ord.goCode === 'A') hasGoA = true;
      if (ord.goCode === 'B') hasGoB = true;

      for (let i = 0; i < ord.count; i++) {
        const angle = (i / Math.max(1, ord.count)) * Math.PI * 2;
        const rad = ord.count > 1 ? 0.9 + (i % 2) * 0.45 : 0;
        const spawnPos = new THREE.Vector3(
          ord.dropPos.x + Math.cos(angle) * rad,
          0,
          ord.dropPos.z + Math.sin(angle) * rad
        );
        const targetVec = new THREE.Vector3(ord.targetPos.x, 0, ord.targetPos.z);
        this.spawnZombieUnit(
          ord.zombieClass,
          spawnPos,
          ord.goCode,
          targetVec,
          ord.targetObstacleId ?? null,
          ord.goCode === 'start',
          false
        );
      }
    }

    this.goAFired = !hasGoA;
    this.goBFired = !hasGoB;

    this.phase = 'raid';
    sound.playGoCode();

    const isSolo = this.totalDeployedAtStart === 0;
    this.triggerBark(
      'ALPHA Z',
      isSolo
        ? 'Solo entry. Low profile, clean bites, cut the alarms.'
        : 'Executing heist. Hit the perimeter and flush the yard!',
      'alpha',
      3.4
    );
    this.emitHUD();
  }

  // =========================================================================
  // Raid Controls: Go-Codes, Rally/Charge, Pause, Crouch/Sprint/Dive, Actions
  // =========================================================================

  private pushCallout(
    text: string,
    tone: TacticalCallout['tone'] = 'emerald',
    duration = 1.85
  ): void {
    this.calloutSeq += 1;
    this.activeCallout = { id: this.calloutSeq, text, tone };
    this.calloutTimer = duration;
  }

  private computeRelativeAngle(fromWorldPos: THREE.Vector3): number | null {
    const dx = fromWorldPos.x - this.alphaPos.x;
    const dz = fromWorldPos.z - this.alphaPos.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return null;
    const yaw = this.cameraRig.getForwardYaw();
    const fx = Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = Math.sin(yaw);
    const lr = (dx * rx + dz * rz) / len;
    const lf = (dx * fx + dz * fz) / len;
    return Math.atan2(lr, lf);
  }

  private findCrosshairPingTarget(): {
    pos: THREE.Vector3;
    human?: HumanEntity;
    obstacle?: ObstacleRuntime;
    label: string;
  } | null {
    if (!this.cameraRig.isFirstPersonActive(this.phase)) return null;
    const eye = new THREE.Vector3(
      this.alphaPos.x,
      this.alphaPos.y + this.cameraRig.getEyeHeight(),
      this.alphaPos.z
    );
    const fwd = this.cameraRig.getForwardVector(new THREE.Vector3());

    // 1. Check living humans within 32m & tight angle of FP crosshair
    let bestHuman: HumanEntity | null = null;
    let bestScore = Infinity;
    for (const h of this.humans) {
      if (!h.alive) continue;
      const toH = new THREE.Vector3(h.pos.x - eye.x, h.pos.y + 1.15 - eye.y, h.pos.z - eye.z);
      const dist = toH.length();
      if (dist > 32 || dist < 1.2) continue;
      toH.divideScalar(dist);
      const dot = fwd.dot(toH);
      if (dot < Math.cos(THREE.MathUtils.degToRad(11))) continue;
      if (!this.hasClearLOS(this.alphaPos, h.pos, false)) continue;
      const score = (1 - dot) * 40 + dist * 0.15;
      if (score < bestScore) {
        bestScore = score;
        bestHuman = h;
      }
    }
    if (bestHuman) {
      return {
        pos: new THREE.Vector3(bestHuman.pos.x, bestHuman.pos.y, bestHuman.pos.z),
        human: bestHuman,
        label: bestHuman.name.toUpperCase(),
      };
    }

    // 2. Check tactical breachable/sabotage obstacles under crosshair
    let bestObs: ObstacleRuntime | null = null;
    let bestObsScore = Infinity;
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const k = obs.def.kind;
      if (
        k !== 'wall_wood_weak' &&
        k !== 'gate' &&
        k !== 'alarm_post' &&
        k !== 'generator' &&
        k !== 'vent'
      ) {
        continue;
      }
      if (k === 'gate' && obs.isOpen) continue;
      if (k === 'alarm_post' && !obs.alarmActive) continue;
      const toO = new THREE.Vector3(obs.def.x - eye.x, Math.max(0.9, obs.def.h * 0.45) - eye.y, obs.def.z - eye.z);
      const dist = toO.length();
      if (dist > 30 || dist < 1.5) continue;
      toO.divideScalar(dist);
      const dot = fwd.dot(toO);
      if (dot < Math.cos(THREE.MathUtils.degToRad(10))) continue;
      const score = (1 - dot) * 40 + dist * 0.15;
      if (score < bestObsScore) {
        bestObsScore = score;
        bestObs = obs;
      }
    }
    if (bestObs) {
      return {
        pos: new THREE.Vector3(bestObs.def.x, 0, bestObs.def.z),
        obstacle: bestObs,
        label: (bestObs.def.tagLabel || bestObs.def.kind).toUpperCase(),
      };
    }

    // 3. Fallback: intersect forward ray with ground plane (clamped inside map)
    const groundDist = fwd.y < -0.05 ? Math.min(26, Math.max(4, -eye.y / fwd.y)) : 14;
    const gx = THREE.MathUtils.clamp(
      eye.x + fwd.x * groundDist,
      -this.level.mapWidth * 0.46,
      this.level.mapWidth * 0.46
    );
    const gz = THREE.MathUtils.clamp(
      eye.z + fwd.z * groundDist,
      -this.level.mapDepth * 0.46,
      this.level.mapDepth * 0.46
    );
    return {
      pos: new THREE.Vector3(gx, 0, gz),
      label: 'PINGED ZONE',
    };
  }

  public triggerGoA(): void {
    if (this.phase !== 'raid' && this.phase !== 'tactical_pause' && this.phase !== 'scout') return;
    if (!this.goAFired) {
      this.releaseGoCodeSquad('A');
    } else {
      // RALLY active zombies (including freshly turned Normies in Mission 1!) to Alpha Z
      sound.playClick();
      sound.playHordeRoar();
      this.effects.spawnCommandBeacon(this.alphaPos, 0x38bdf8);
      this.commandBeaconPos = this.alphaPos.clone();
      this.commandBeaconTimer = 4.0;
      for (const z of this.zombies) {
        if (!z.alive || !z.active) continue;
        z.orderTarget = new THREE.Vector3(this.alphaPos.x, 0, this.alphaPos.z);
        z.aggroHumanId = null;
        z.path = [];
        z.frenzyTimer = Math.max(z.frenzyTimer, 2.5);
      }
      this.pushCallout('HORDE RALLY ON YOU', 'cyan', 1.9);
      this.triggerBark('ALPHA Z', 'Rally on me!', 'alpha', 2.0);
      this.emitHUD();
    }
  }

  public triggerGoB(): void {
    if (this.phase !== 'raid' && this.phase !== 'tactical_pause' && this.phase !== 'scout') return;
    if (!this.goBFired) {
      this.releaseGoCodeSquad('B');
    } else {
      // First-Person Crosshair Ping CHARGE: send horde straight at what you're aiming at!
      sound.playGoCode();
      sound.playHordeRoar();
      const ping = this.findCrosshairPingTarget();
      if (ping) {
        this.effects.spawnCommandBeacon(ping.pos, ping.human ? 0xef4444 : 0xf97316);
        this.commandBeaconPos = ping.pos.clone();
        this.commandBeaconTimer = 5.5;
      }
      for (const z of this.zombies) {
        if (!z.alive || !z.active) continue;
        if (ping) {
          z.orderTarget = new THREE.Vector3(ping.pos.x, 0, ping.pos.z);
          z.aggroHumanId = ping.human ? ping.human.id : null;
          z.targetObstacleId = ping.obstacle ? ping.obstacle.def.id : null;
          z.path = [];
          z.frenzyTimer = Math.max(z.frenzyTimer, 4.5);
        } else {
          const nearest = this.findNearestLivingHuman(z.pos, true);
          if (nearest) {
            z.orderTarget = new THREE.Vector3(nearest.pos.x, 0, nearest.pos.z);
            z.aggroHumanId = nearest.id;
            z.path = [];
            z.frenzyTimer = Math.max(z.frenzyTimer, 4.0);
          }
        }
      }
      this.pushCallout(
        ping ? `CHARGING ${ping.label}` : 'ALL SQUADS CHARGE!',
        ping?.human ? 'crimson' : 'gold',
        2.1
      );
      this.triggerBark(
        'ALPHA Z',
        ping ? `Horde—swarm ${ping.label}!` : 'All squads—CHARGE!',
        'alpha',
        2.0
      );
      this.emitHUD();
    }
  }

  private releaseGoCodeSquad(code: 'A' | 'B'): void {
    this.beginGoCrane(code);
    this.endGoCrane();
  }

  /**
   * Hold-to-Watch Hero Crane (A / B):
   * - If Slot A/B is still staged -> launches that Hero immediately AND holds the overhead
   *   crane tracking their live movement for as long as the player holds the button!
   * - If Slot A/B is ALREADY active -> pressing & holding A/B again cranes back above that
   *   Hero so the player can watch their raid progress anytime, releasing back to Cole on let-go!
   */
  public beginGoCrane(code: 'A' | 'B'): void {
    if (this.phase !== 'raid' && this.phase !== 'tactical_pause' && this.phase !== 'go_cinematic') {
      return;
    }

    const alreadyFired = code === 'A' ? this.goAFired : this.goBFired;
    if (this.phase === 'tactical_pause') {
      this.phase = 'raid';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
      this.effects.clearBlueprintArrows();
    }

    let watched: ZombieEntity | null = null;

    if (!alreadyFired) {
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
      if (released.length > 0) {
        watched =
          released.find((z) => z.zClass === 'brute' || z.zClass === 'crawler') ?? released[0];
        sound.playHeroCall(watched.zClass);
        this.pushCallout(
          `GO-${code} • ${watched.callsign} UNLEASHED (HOLD TO WATCH)`,
          'emerald',
          2.2
        );
        this.triggerBark(
          'ALPHA Z',
          `GO-${code}! ${watched.callsign} moving in — hold ${code} to watch from overhead.`,
          'alpha',
          2.6
        );
      }
    } else {
      // Re-watch an already launched Hero live from the overhead crane!
      watched =
        this.zombies.find((z) => z.alive && z.goCode === code) ??
        this.zombies.find((z) => z.alive && z.active) ??
        null;
      if (watched) {
        sound.playClick();
      }
    }

    if (!watched) {
      this.emitHUD();
      return;
    }

    const targetId = watched.id;
    this.craneWatchingSlot = code;
    this.goCinematicLabel = `WATCHING ${watched.callsign} [SLOT ${code}] • RELEASE TO RETURN`;
    this.cameraRig.startHeroCraneWatch(
      () => {
        const z = this.zombies.find((item) => item.id === targetId && item.alive);
        return z ? z.pos : null;
      },
      alreadyFired ? 0.25 : 0.72,
      () => {
        this.craneWatchingSlot = null;
        this.goCinematicLabel = '';
        if (this.phase === 'go_cinematic') {
          this.phase = 'raid';
        }
        this.emitHUD();
      }
    );
    this.emitHUD();
  }

  public endGoCrane(): void {
    this.cameraRig.endHeroCraneWatch();
  }

  /**
   * Hold A / B -> Look at a guard, alarm, lamp, vent, or ground spot -> Release to give a new live order!
   */
  public beginCompanionAim(slot: 'A' | 'B'): void {
    if (this.phase !== 'raid' && this.phase !== 'scout' && this.phase !== 'tactical_pause') return;
    if (this.phase === 'scout' && this.zombies.length === 0 && this.totalDeployedAtStart > 0) {
      // Auto-deploy staged pack so holding A/B even from Scout works seamlessly!
      this.autoPlan();
      this.executeHeist();
    }
    this.aimOrderSlot = slot;
    this.fpsViewmodel.setCompanionOrdering(slot);
    this.updateAimOrderTarget();
    sound.playClick();
    triggerHaptic('tick');
    this.emitHUD();
  }

  /**
   * Called on release of A or B:
   * - Tap (`wasHold === false`): sends companion to its planned target (or launches if staged).
   * - Hold (`wasHold === true`): sends companion straight to whatever Cole is looking at!
   */
  public commitCompanionOrder(slot: 'A' | 'B', wasHold: boolean): void {
    const targetPos = this.aimOrderPos?.clone() ?? null;
    const targetHumanId = this.aimOrderHumanId;
    const targetObsId = this.aimOrderObstacleId;
    const targetLabel = this.aimOrderLabel || 'WAYPOINT';
    this.aimOrderSlot = null;
    this.aimOrderLabel = '';
    this.aimOrderPos = null;
    this.aimOrderHumanId = null;
    this.aimOrderObstacleId = null;
    this.fpsViewmodel.setCompanionOrdering(null);
    this.effects.setAimOrderArc(false, this.alphaPos, this.alphaPos, 0x38bdf8, false, this.animTime);

    if (this.phase === 'scout' && this.zombies.length === 0 && this.totalDeployedAtStart > 0) {
      this.autoPlan();
      this.executeHeist();
    }

    if (!wasHold) {
      // Short tap: launch staged companion to its planned objective (or re-commit active companion)
      const alreadyFired = slot === 'A' ? this.goAFired : this.goBFired;
      if (!alreadyFired) {
        this.releaseGoCodeSquad(slot);
      } else {
        const z = this.zombies.find((item) => item.alive && item.goCode === slot);
        if (z) {
          sound.playHeroCall(z.zClass);
          z.fleeTimer = 0;
          z.frenzyTimer = Math.max(z.frenzyTimer, 2.0);
          this.pushCallout(`${z.callsign} [${slot}] ADVANCING`, 'cyan', 1.6);
        }
      }
      this.emitHUD();
      return;
    }

    this.fpsViewmodel.triggerOrderSnap();
    triggerHaptic('lock');

    // Release after Hold: direct companion to live looked-at target!
    if (slot === 'A') this.goAFired = true;
    else this.goBFired = true;

    let assigned = 0;
    let callsign: string = slot;
    for (const z of this.zombies) {
      if (!z.alive || z.goCode !== slot) continue;
      if (!z.active) {
        z.active = true;
        z.rig.group.visible = true;
      }
      if (targetPos) {
        z.orderTarget = targetPos.clone();
        z.targetObstacleId = targetObsId;
        z.aggroHumanId = targetHumanId;
        z.fleeTimer = 0;
        z.frenzyTimer = 2.6;
        z.path = [];
        z.lastPathGoal = null;
      }
      callsign = z.callsign;
      assigned++;
    }

    if (assigned > 0 && targetPos) {
      sound.playGoCode();
      this.effects.spawnLureRipple(targetPos);
      this.pushCallout(`${callsign} [${slot}] → ${targetLabel}`, slot === 'A' ? 'cyan' : 'gold', 2.0);
    } else {
      sound.playClick();
    }
    this.emitHUD();
  }

  private updateAimOrderTarget(): void {
    if (!this.aimOrderSlot) {
      this.effects.setAimOrderArc(false, this.alphaPos, this.alphaPos, 0x38bdf8, false, this.animTime);
      return;
    }
    const camPos = this.cameraRig.camera.position;
    const dir = new THREE.Vector3();
    this.cameraRig.getForwardVector(dir);
    const arcColor = this.aimOrderSlot === 'A' ? 0x38bdf8 : 0xf59e0b;
    const right = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const handFrom = new THREE.Vector3(
      camPos.x - right.x * 0.28 + dir.x * 0.55,
      camPos.y - 0.24 + dir.y * 0.55,
      camPos.z - right.z * 0.28 + dir.z * 0.55
    );

    // 1. Check living guard/civilian near reticle
    let bestHuman: HumanEntity | null = null;
    let bestScore = 0.975;
    for (const h of this.humans) {
      if (!h.alive) continue;
      const to = new THREE.Vector3(h.pos.x - camPos.x, h.pos.y + 1.15 - camPos.y, h.pos.z - camPos.z);
      const d = to.length();
      if (d > 48 || d < 0.8) continue;
      to.divideScalar(d);
      const dot = to.dot(dir);
      if (dot > bestScore) {
        bestScore = dot;
        bestHuman = h;
      }
    }
    if (bestHuman) {
      this.aimOrderPos = bestHuman.pos.clone();
      this.aimOrderHumanId = bestHuman.id;
      this.aimOrderObstacleId = null;
      this.aimOrderLabel = bestHuman.name.toUpperCase();
      this.effects.setAimOrderArc(true, handFrom, this.aimOrderPos, arcColor, true, this.animTime);
      return;
    }

    // 2. Check tactical obstacle (alarm, generator, lamp, weak_wall, vent, gate, propane, feral_cage, oil_slick)
    let bestObs: ObstacleRuntime | null = null;
    let bestObsScore = 0.97;
    for (const o of this.obstacles) {
      if (o.destroyed) continue;
      const k = o.def.kind;
      if (
        k !== 'alarm_post' &&
        k !== 'generator' &&
        k !== 'lamp_pole' &&
        k !== 'wall_wood_weak' &&
        k !== 'vent' &&
        k !== 'gate' &&
        k !== 'propane' &&
        k !== 'feral_cage' &&
        k !== 'oil_slick'
      ) {
        continue;
      }
      const to = new THREE.Vector3(o.def.x - camPos.x, Math.max(0.5, o.def.h * 0.5) - camPos.y, o.def.z - camPos.z);
      const d = to.length();
      if (d > 48 || d < 1.0) continue;
      to.divideScalar(d);
      const dot = to.dot(dir);
      if (dot > bestObsScore) {
        bestObsScore = dot;
        bestObs = o;
      }
    }
    if (bestObs) {
      this.aimOrderPos = new THREE.Vector3(bestObs.def.x, 0, bestObs.def.z);
      this.aimOrderHumanId = null;
      this.aimOrderObstacleId = bestObs.def.id;
      this.aimOrderLabel = (bestObs.def.tagLabel ?? bestObs.def.kind.replace(/_/g, ' ')).toUpperCase();
      this.effects.setAimOrderArc(true, handFrom, this.aimOrderPos, arcColor, true, this.animTime);
      return;
    }

    // 3. Fallback: ground plane raycast ahead of crosshair
    let gx = this.alphaPos.x + dir.x * 16;
    let gz = this.alphaPos.z + dir.z * 16;
    if (dir.y < -0.04) {
      const t = Math.min(46, Math.max(2, -camPos.y / dir.y));
      gx = camPos.x + dir.x * t;
      gz = camPos.z + dir.z * t;
    }
    const halfW = this.level.mapWidth * 0.48;
    const halfD = this.level.mapDepth * 0.48;
    this.aimOrderPos = new THREE.Vector3(
      THREE.MathUtils.clamp(gx, -halfW, halfW),
      0,
      THREE.MathUtils.clamp(gz, -halfD, halfD)
    );
    this.aimOrderHumanId = null;
    this.aimOrderObstacleId = null;
    this.aimOrderLabel = 'MOVE HERE';
    this.effects.setAimOrderArc(true, handFrom, this.aimOrderPos, arcColor, false, this.animTime);
  }

  public isFirearmEquipped(): boolean {
    return this.equippedWeapon !== 'none';
  }

  /** Context-smart LENS button (and RMB / V): ADS scope when armed, Recon Binoculars when unarmed. */
  public toggleLensOrAim(): void {
    if (this.equippedWeapon !== 'none' && this.phase !== 'captured') {
      if (this.isLensActive) {
        this.isLensActive = false;
        this.cameraRig.setLensMode(false);
        this.scanHeld = false;
      }
      this.toggleAim();
      return;
    }
    this.toggleLens();
  }

  /** Dedicated Binoculars toggle (desktop KeyB) available even when carrying a firearm. */
  public toggleBinoculars(): void {
    this.toggleLens();
  }

  /** Toggle Far Cry 3 Recon Binoculars / Tactical Lens (zooms 30°, auto-tags enemies & sabotage targets). */
  public toggleLens(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    this.isLensActive = !this.isLensActive;
    if (this.isLensActive) {
      this.isAiming = false;
      this.aimLocked = false;
      this.aimHeadLocked = false;
      this.aimLockTimer = 0;
      this.cameraRig.setAimMode(false);
    }
    this.cameraRig.setLensMode(this.isLensActive);
    this.scanHeld = this.isLensActive;
    sound.playScan();
    this.emitHUD();
  }

  /** Enter or exit Prone crawl stance (activated by holding Crouch button). */
  public setProne(prone: boolean): void {
    if (this.climbState) return;
    this.proneToggle = prone;
    this.isProne = prone;
    if (prone) {
      this.crouchToggle = false;
      this.isCrouching = false;
      this.sprintToggle = false;
      this.isSprinting = false;
      this.pushCallout('PRONE — LOW STEALTH PROFILE', 'emerald', 1.3);
    }
    sound.playClick();
    this.emitHUD();
  }

  private triggerComicBurst(text: string, color: string, worldPos?: THREE.Vector3): void {
    let sx = this.bossTitleCard ? 0.68 : 0.5;
    let sy = this.bossTitleCard ? 0.44 : 0.36;
    if (worldPos) {
      const p = this.cameraRig.worldToScreen(worldPos);
      if (p.visible) {
        sx = THREE.MathUtils.clamp(p.x, 0.18, 0.82);
        sy = THREE.MathUtils.clamp(p.y - 0.08, 0.16, 0.65);
      }
    }
    this.comicBurst = { id: this.burstSeq++, text, color, screenX: sx, screenY: sy };
    this.comicBurstTimer = 0.65;
  }

  private showBossTitleCard(name: string, title: string, color = '#facc15'): void {
    this.bossTitleCard = { id: this.burstSeq++, name, title, color };
    this.bossTitleTimer = 1.65;
    sound.playAlert();
  }

  public toggleAlphaReflex(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    const on = this.alphaReflex.toggle();
    sound.playClick();
    if (on) {
      this.pushCallout('ALPHA REFLEX — TARGET WEAKPOINTS', 'cyan', 1.4);
    }
    this.emitHUD();
  }

  public isReflexActive(): boolean {
    return this.alphaReflex.active;
  }

  public selectWeapon(weaponId: WeaponId): void {
    if (!this.unlockedWeapons.includes(weaponId)) return;
    this.equippedWeapon = weaponId;
    this.isAiming = false;
    this.aimLocked = false;
    this.aimLockTimer = 0;
    this.cameraRig.setAimMode(false);
    this.alphaRig.setWeapon?.(weaponId);
    this.fpsViewmodel.setWeapon(weaponId, true);
    if (weaponId !== 'none') {
      this.fpsViewmodel.setAmmo(this.ammoByWeapon[weaponId], this.maxAmmoByWeapon[weaponId]);
    }
    sound.playClick();
    this.emitHUD();
  }

  private chargeHeroOverdrive(slot: 'A' | 'B' | undefined, amount: number): void {
    const mult = this.perks.has('alpha_dominance') ? 1.4 : 1.0;
    if (slot === 'B') {
      this.overdriveChargeB = Math.min(100, this.overdriveChargeB + amount * mult);
    } else if (slot === 'A') {
      this.overdriveChargeA = Math.min(100, this.overdriveChargeA + amount * mult);
    }
  }

  public triggerHeroOverdrive(slot: 'A' | 'B'): boolean {
    const charge = slot === 'A' ? this.overdriveChargeA : this.overdriveChargeB;
    if (charge < 100) return false;
    const hero = this.zombies.find((z) => z.alive && z.active && z.goCode === slot);
    if (!hero) return false;

    if (slot === 'A') this.overdriveChargeA = 0;
    else this.overdriveChargeB = 0;

    const meta = HERO_OVERDRIVE_META[hero.zClass];
    this.triggerComicBurst(meta.name.toUpperCase() + '!', meta.color, hero.pos);
    this.pushCallout(`${hero.callsign}: ${meta.name}!`, 'gold', 2.4);
    sound.playExplosion();
    this.cameraRig.addShake(0.32);

    if (hero.zClass === 'normie') {
      // Bloodhound Howl: reveals & panics guards within 16m
      this.fogOfWar.revealCircle(hero.pos.x, hero.pos.z, 18);
      for (const h of this.humans) {
        if (!h.alive || h.pos.distanceTo(hero.pos) > 16) continue;
        h.state = 'panic';
        h.slowTimer = Math.max(h.slowTimer, 3.2);
      }
    } else if (hero.zClass === 'crawler') {
      // Acid Tunnel: corrosive AoE + heals Vent
      hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * 0.45));
      for (const h of this.humans) {
        if (!h.alive || h.pos.distanceTo(hero.pos) > 7.5) continue;
        h.shieldBroken = true;
        this.damageHumanByGunfire(h, 52, false);
      }
    } else if (hero.zClass === 'skittish') {
      // Grid Overload: blacks out compound lights & alarms for 12s!
      for (const obs of this.obstacles) {
        if (obs.def.kind === 'lamp_pole' || obs.def.kind === 'watchtower') {
          obs.powered = false;
          obs.spotlightCone?.setVisible(false);
        } else if (obs.def.kind === 'alarm_post') {
          obs.alarmActive = false;
          obs.handle.setGeneratorActive?.(false);
        }
      }
      this.blackoutActive = true;
      this.lighting.setBlackout(true);
    } else if (hero.zClass === 'brute') {
      // Seismic Slam: breaks shields & knocks back within 7m
      this.effects.spawnExplosion(hero.pos);
      for (const h of this.humans) {
        if (!h.alive || h.pos.distanceTo(hero.pos) > 7.0) continue;
        h.shieldBroken = true;
        h.slowTimer = Math.max(h.slowTimer, 3.5);
        this.injureHumanFromBlast(h);
      }
    } else if (hero.zClass === 'kamikaze') {
      // Cluster Melt: triple incendiary burst without killing Fuse!
      for (const [ox, oz] of [[0, 0], [2.8, 1.2], [-2.8, -1.2]]) {
        const bp = new THREE.Vector3(hero.pos.x + ox, 0.5, hero.pos.z + oz);
        this.effects.spawnExplosion(bp);
        this.reinforcementTruck?.checkBlast(bp, 4.5, 65);
        for (const h of this.humans) {
          if (h.alive && h.pos.distanceTo(bp) <= 4.8) this.injureHumanFromBlast(h);
        }
      }
    }
    this.emitHUD();
    return true;
  }

  private executeCompanionTeamUp(hero: ZombieEntity): void {
    this.triggerComicBurst('TEAM-UP!', '#38bdf8', hero.pos);
    sound.playScan();
    if (hero.zClass === 'brute') {
      // Fastball Roof Boost!
      this.alphaVelY = 11.2;
      this.alphaPos.y += 1.6;
      const fx = Math.sin(this.cameraRig.getForwardYaw());
      const fz = -Math.cos(this.cameraRig.getForwardYaw());
      this.alphaPos.x += fx * 3.8;
      this.alphaPos.z += fz * 3.8;
      this.clampToMap(this.alphaPos, 0.8);
      this.pushCallout('BRUCE FASTBALL BOOST!', 'cyan', 2.0);
    } else if (hero.zClass === 'skittish') {
      this.sporeCloakTimer = 5.5;
      this.pushCallout('TWITCH SPORE CLOAK (5.5s)!', 'cyan', 2.2);
    } else if (hero.zClass === 'normie') {
      this.fogOfWar.revealCircle(this.alphaPos.x, this.alphaPos.z, 24);
      for (const h of this.humans) {
        if (h.alive && h.pos.distanceTo(this.alphaPos) <= 13) {
          h.state = 'panic';
          h.slowTimer = Math.max(h.slowTimer, 2.5);
        }
      }
      this.pushCallout('HOUND PACK HOWL!', 'emerald', 2.2);
    } else if (hero.zClass === 'crawler') {
      const gate = this.obstacles.find((o) => o.def.kind === 'gate' && !o.isOpen);
      if (gate) this.openGate(gate, 'VENT', 'Crawler popped the gate latch!');
      else this.pushCallout('VENT READY — NO LOCKED GATE', 'cyan', 1.6);
    } else if (hero.zClass === 'kamikaze') {
      const nearest = this.humans.find((h) => h.alive && h.pos.distanceTo(this.alphaPos) <= 14);
      const bp = nearest ? nearest.pos.clone() : this.alphaPos.clone().add(new THREE.Vector3(0, 0.4, -5));
      this.effects.spawnExplosion(bp);
      sound.playExplosion();
      for (const h of this.humans) {
        if (h.alive && h.pos.distanceTo(bp) <= 4.5) this.injureHumanFromBlast(h);
      }
      this.pushCallout('FUSE PRIMED BLAST!', 'gold', 2.0);
    }
    this.chargeHeroOverdrive(hero.goCode === 'B' ? 'B' : 'A', 22);
    this.masteryDelta.packAlpha += 12;
  }

  private computeActContext(
    biteLock: ReturnType<LevelSession['findBiteTarget']>,
    interactLock: ReturnType<LevelSession['findInteractTarget']>
  ): { label: string; kind: NonNullable<MissionHUDState['actKind']> } {
    return resolveActContext({
      phase: this.phase,
      equippedWeapon: this.equippedWeapon,
      ammo: this.equippedWeapon === 'none' ? 0 : (this.ammoByWeapon[this.equippedWeapon] ?? 0),
      isAiming: this.isAiming,
      isLensActive: this.isLensActive,
      biteUnlocked: this.biteUnlocked,
      lureUnlocked: this.lureUnlocked,
      blueprintUnlocked: Boolean(this.save.unlockedFeatures.blueprintDrops || this.totalDeployedAtStart > 0),
      plantedC4Count: this.plantedC4.length,
      hasBiteLock: Boolean(biteLock),
      biteIsStealth: Boolean(biteLock?.isStealth),
      chainTakedownReady: this.chainTakedownTimer > 0,
      interactKind: interactLock?.kind ?? null,
      interactLabel: interactLock?.label ?? '',
    });
  }

  /** Unified contextual Act button action (label changes with context, button NEVER moves/resizes). */
  public actionContextAct(): void {
    const biteLock = this.findBiteTarget();
    const interactLock = this.findInteractTarget();
    const ctx = this.computeActContext(biteLock, interactLock);
    switch (ctx.kind) {
      case 'extract':
        this.finishCapturedOutpost();
        break;
      case 'detonate':
        this.detonateC4();
        break;
      case 'stealth_bite':
      case 'bite':
        this.actionBite();
        break;
      case 'interact':
        this.actionInteract();
        break;
      case 'shoot':
        this.actionShoot();
        break;
      case 'lure':
        this.actionLure();
        break;
      case 'plan':
        this.openBlueprint();
        break;
    }
  }

  public skipCinematic(): void {
    if (this.phase === 'captured' && this.cameraRig.isCaptureSweeping()) {
      this.cameraRig.skipCaptureSweep();
      this.emitHUD();
      return;
    }
    if (this.cameraRig.isHeroCraneActive()) {
      this.cameraRig.stopHeroCraneImmediate();
      this.craneWatchingSlot = null;
      this.goCinematicLabel = '';
      this.emitHUD();
      return;
    }
    if (this.phase !== 'go_cinematic') return;
    this.cameraRig.skipGoCinematic();
    this.phase = 'raid';
    this.goCinematicLabel = '';
    this.emitHUD();
  }

  public setPauseRouteSlot(slot: 'all' | 'A' | 'B'): void {
    this.pauseRouteSlot = slot;
    sound.playClick();
    if (this.phase === 'tactical_pause') {
      this.refreshTacticalPauseArrows();
    }
    this.emitHUD();
  }

  private refreshTacticalPauseArrows(): void {
    const orders: BlueprintOrder[] = [];
    for (const z of this.zombies) {
      if (!z.alive || !z.orderTarget) continue;
      const matches = this.pauseRouteSlot === 'all' || z.goCode === this.pauseRouteSlot;
      if (!matches) continue;
      orders.push({
        id: `pause_${z.id}`,
        zombieClass: z.zClass,
        count: 1,
        dropPos: { x: z.pos.x, z: z.pos.z },
        targetPos: { x: z.orderTarget.x, z: z.orderTarget.z },
        goCode: z.goCode === 'B' ? 'B' : 'A',
      });
    }
    this.effects.setBlueprintArrows(orders);
  }

  public toggleTacticalPause(): void {
    if (this.phase === 'raid' || this.phase === 'scout') {
      sound.playClick();
      if (this.cameraRig.isHeroCraneActive()) {
        this.cameraRig.stopHeroCraneImmediate();
        this.craneWatchingSlot = null;
      }
      this.phase = 'tactical_pause';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = true;
      this.refreshTacticalPauseArrows();
      this.emitHUD();
    } else if (this.phase === 'tactical_pause') {
      sound.playClick();
      this.phase = this.totalDeployedAtStart > 0 || this.zombies.length > 0 ? 'raid' : 'scout';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
      this.effects.clearBlueprintArrows();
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

    const tapHuman = this.findNearestLivingHuman(hit, false, 3.4);

    let reRouted = 0;
    const names: string[] = [];
    let targetLabel = tapHuman ? tapHuman.name.toUpperCase() : 'WAYPOINT';

    for (const z of this.zombies) {
      if (!z.alive) continue;
      if (this.pauseRouteSlot !== 'all' && z.goCode !== this.pauseRouteSlot) continue;

      const snapObs = this.findSnapObstacle(hit.x, hit.z, z.zClass);
      const goal = snapObs
        ? new THREE.Vector3(snapObs.def.x, 0, snapObs.def.z)
        : tapHuman
          ? tapHuman.pos.clone()
          : hit.clone();
      if (snapObs) {
        targetLabel = (snapObs.def.tagLabel ?? snapObs.def.kind.replace(/_/g, ' ')).toUpperCase();
      }

      z.orderTarget = goal;
      z.targetObstacleId = snapObs ? snapObs.def.id : null;
      z.aggroHumanId = tapHuman ? tapHuman.id : null;
      z.fleeTimer = 0; // Override panic so Twitch obeys the fresh order!
      z.path = [];
      z.lastPathGoal = null;
      reRouted++;
      names.push(z.callsign);
    }

    if (reRouted > 0) {
      sound.playGoCode();
      this.effects.spawnLureRipple(hit);
      this.refreshTacticalPauseArrows();
      this.pushCallout(`ROUTED ${names.join(' + ')} → ${targetLabel}`, 'cyan', 2.0);
      this.emitHUD();
    } else {
      sound.playClick();
      this.pushCallout('NO LIVING HEROES IN SELECTED SLOT', 'gold', 1.5);
      this.emitHUD();
    }
  }

  /**
   * Snappy MGSV Crouch & Crouch-Dive!
   * - If sprinting -> trigger forward MGSV Crouch-Dive (0.44s @ 10.8 m/s) landing cleanly crouched!
   * - Otherwise cleanly toggle crouchToggle (never fought by joystick!).
   */
  public toggleCrouch(): void {
    if (this.climbState || this.diveTimer > 0) return;

    if (this.isSprinting && this.lastMoveMag > 0.25) {
      this.isAiming = false;
      this.aimLocked = false;
      this.aimLockTimer = 0;
      this.cameraRig.setAimMode(false);
      this.diveTimer = 0.42;
      this.diveDirX = Math.sin(this.cameraRig.getForwardYaw());
      this.diveDirZ = -Math.cos(this.cameraRig.getForwardYaw());
      this.crouchToggle = true;
      this.sprintToggle = false;
      this.isCrouching = true;
      this.isSprinting = false;
      this.effects.spawnDiveDust(this.alphaPos);
      this.cameraRig.addShake(0.14);
      sound.playLure();
      this.emitHUD();
      return;
    }

    if (this.proneToggle) {
      this.proneToggle = false;
      this.isProne = false;
      this.crouchToggle = true;
      this.isCrouching = true;
    } else {
      this.crouchToggle = !this.crouchToggle;
      this.isCrouching = this.crouchToggle;
    }
    this.isSprinting = false;
    sound.playClick();
    this.emitHUD();
  }

  public setWorldMapAvailable(avail: boolean, zoneName = ''): void {
    void avail;
    void zoneName;
  }

  public actionJump(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    if (this.climbState || this.diveTimer > 0) return;
    const surfaceY = this.getWalkableSurfaceY(this.alphaPos.x, this.alphaPos.z);
    if (this.alphaPos.y <= surfaceY + 0.14 && Math.abs(this.alphaVelY) < 0.2) {
      this.alphaVelY = 8.4;
      this.alphaPos.y += 0.08;
      this.crouchToggle = false;
      this.isCrouching = false;
      this.effects.spawnDiveDust(this.alphaPos);
      sound.playLure();
      this.emitHUD();
    }
  }

  public toggleAim(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    if (this.equippedWeapon === 'none') return;
    if (!this.isAiming && this.ammoByWeapon[this.equippedWeapon] <= 0) {
      sound.playClick();
      this.pushCallout('OUT OF AMMO — LOOT ARMORY', 'gold', 1.4);
      this.emitHUD();
      return;
    }
    this.isAiming = !this.isAiming;
    if (this.isAiming && this.isLensActive) {
      this.isLensActive = false;
      this.cameraRig.setLensMode(false);
    }
    // Keep auto-tagging active while ADS so enemies highlight nicely
    this.scanHeld = this.isAiming || this.isLensActive;
    if (!this.isAiming) {
      this.aimLocked = false;
      this.aimHeadLocked = false;
      this.aimLockTimer = 0;
    }
    this.cameraRig.setAimMode(this.isAiming);
    sound.playClick();
    this.emitHUD();
  }

  public finishCapturedOutpost(): void {
    if (this.completed || this.captureSaved) return;
    this.completed = true;
    this.captureSaved = true;
    this.isAiming = false;
    this.aimLocked = false;
    this.cameraRig.setAimMode(false);
    sound.setRainAmbience(false);
    this.callbacks.onMissionComplete(this.buildResultPayload(true, false));
  }

  public toggleSprint(): void {
    if (this.climbState || this.diveTimer > 0) return;
    this.sprintToggle = !this.sprintToggle;
    if (this.sprintToggle) {
      this.crouchToggle = false;
      this.isCrouching = false;
    }
    sound.playClick();
    this.emitHUD();
  }

  public setScanHeld(held: boolean): void {
    if (held && !this.scanUnlocked) return;
    if (held === this.scanHeld) return;
    this.scanHeld = held;
    this.fpsViewmodel.setScanning(held);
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
    if (next === 'none' && this.isAiming) {
      this.isAiming = false;
      this.aimLocked = false;
      this.aimHeadLocked = false;
      this.aimLockTimer = 0;
      this.cameraRig.setAimMode(false);
    } else if (next !== 'none' && this.isLensActive) {
      this.isLensActive = false;
      this.cameraRig.setLensMode(false);
    }
    this.alphaRig.setWeapon?.(next);
    this.fpsViewmodel.setWeapon(next);
    this.fpsViewmodel.setAmmo(
      next === 'none' ? 0 : this.ammoByWeapon[next],
      next === 'none' ? 1 : this.maxAmmoByWeapon[next]
    );
    sound.playClick();
    this.emitHUD();
  }

  /**
   * Visceral Far Cry 3 Bite Takedown!
   * - Snap-lunges toward target (including rooftop drop assassinations!), crisp 32ms hitstop, FOV punch!
   * - 1-hit instant silent conversion on ALL civilians, ALL unaware/flanked guards/snipers, & ALL blast-injured humans.
   * - Front-on alerted armored guard/shotgunner/Nemesis: 48 dmg + floating HP bar + stagger!
   */
  public actionPrimaryAttack(): void {
    if (this.equippedWeapon === 'none') {
      this.actionBite();
    } else {
      this.actionShoot();
    }
  }

  public actionBite(): void {
    if (!this.biteUnlocked) return;
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    if (this.alphaAttackTimer > 0.05 || this.climbState) return;

    let lock = this.findBiteTarget();
    if (!lock && this.chainTakedownTimer > 0) {
      let bestChain: HumanEntity | null = null;
      let bestDist = 5.5;
      for (const h of this.humans) {
        if (!h.alive || h.inWatchtowerId || h.def.archetype === 'civilian') continue;
        const d = Math.hypot(h.pos.x - this.alphaPos.x, h.pos.z - this.alphaPos.z);
        if (d <= bestDist) {
          bestDist = d;
          bestChain = h;
        }
      }
      if (bestChain) {
        lock = { human: bestChain, isStealth: true, label: 'CHAIN!' };
      }
    }
    if (!lock) return;

    const { human: target, isStealth } = lock;
    const wasChain = this.chainTakedownTimer > 0;
    this.chainTakedownTimer = 0;

    // Snap-lunge right onto the target (handles drop assassination from rooftops cleanly!)
    const dx = target.pos.x - this.alphaPos.x;
    const dz = target.pos.z - this.alphaPos.z;
    const horizDist = Math.hypot(dx, dz);
    this.alphaFacingYaw = Math.atan2(dx, dz);
    if (horizDist > 0.95) {
      const pull = horizDist - 0.92;
      this.alphaPos.x += (dx / horizDist) * pull;
      this.alphaPos.z += (dz / horizDist) * pull;
    }
    const wasDropAssassination = this.alphaPos.y > target.pos.y + 0.6;
    if (wasDropAssassination) {
      this.alphaPos.y = target.pos.y;
      this.alphaVelY = 0;
      this.effects.spawnDiveDust(this.alphaPos);
      this.triggerComicBurst('DFA!', '#facc15', target.pos);
      this.pushCallout('DEATH FROM ABOVE! CHAIN READY', 'gold', 2.0);
      this.chainTakedownTimer = 1.4;
      this.alphaReflex.charge(28);
      this.masteryDelta.predator += 24;
    } else if (wasChain) {
      this.triggerComicBurst('CHAIN!', '#4ade80', target.pos);
      this.alphaReflex.charge(22);
      this.masteryDelta.predator += 20;
    } else if (isStealth) {
      this.triggerComicBurst('CRUNCH!', '#4ade80', target.pos);
      this.chainTakedownTimer = 1.15;
      this.alphaReflex.charge(18);
      this.masteryDelta.predator += 16;
    } else {
      this.alphaReflex.charge(12);
      this.masteryDelta.predator += 10;
    }
    if (this.perks.has('cannibal_clotting')) {
      this.alphaHp = Math.min(this.alphaMaxHp, this.alphaHp + 18);
    }

    this.alphaAttackTimer = 0.4;
    this.hitstopTimer = 0.032;
    this.hitMarkerTimer = 0.16;
    this.hitMarkerHeadshot = wasDropAssassination;
    this.fpsViewmodel.triggerBite();
    sound.playBite();
    this.cameraRig.addPunch(wasDropAssassination ? 0.85 : 0.6);
    this.cameraRig.addShake(wasDropAssassination ? 0.28 : 0.2);
    this.effects.spawnBloodDecal(target.pos, true);

    // Check if any of Cole's Zombie Companions is currently pinning/distracting this guard within 3.2m!
    const companionAssisting = this.zombies.some(
      (z) => z.alive && z.active && Math.hypot(z.pos.x - target.pos.x, z.pos.z - target.pos.z) <= 3.4
    );
    const isCivilianPre = target.def.archetype === 'civilian';
    const isBossPre =
      target.def.archetype === 'nemesis_dale' || target.def.archetype === 'nemesis_mara';
    const guardFacingAlpha =
      (target.state === 'combat' || target.suspicion >= 0.85) &&
      !isStealth &&
      !target.injured &&
      !isCivilianPre &&
      !companionAssisting &&
      target.slowTimer <= 0;

    // Riot Heavy frontal 120° Ballistic Shield blocks frontal bites unless flanked or shield-broken!
    if (
      target.def.archetype === 'heavy' &&
      !target.shieldBroken &&
      !target.injured &&
      !companionAssisting
    ) {
      if (evaluateRiotShieldBlock(this.alphaPos, target.pos, target.facingYaw, target.shieldBroken, target.injured)) {
        const toAttX = this.alphaPos.x - target.pos.x;
        const toAttZ = this.alphaPos.z - target.pos.z;
        const distAtt = Math.max(0.1, Math.hypot(toAttX, toAttZ));
        this.alphaPos.x += (toAttX / distAtt) * 2.4;
        this.alphaPos.z += (toAttZ / distAtt) * 2.4;
        this.clampToMap(this.alphaPos, 0.8);
        this.damageAlphaZ(14, target.pos);
        this.cameraRig.addShake(0.42);
        sound.playShieldRicochet();
        triggerHaptic('heavy');
        this.pushCallout('RIOT SHIELD — ATTACK FROM BEHIND!', 'crimson', 2.2);
        this.emitHUD();
        return;
      }
    }

    // FAR CRY 3 TACTICAL RISK-REWARD:
    // Running straight at an alerted, combat-ready armed guard's face gets PARRY-SHOVED & blasted!
    // Use stealth, flanking, shadows, or Companion A/B distractions to secure clean bites!
    if (guardFacingAlpha) {
      const pushDist = Math.max(0.1, Math.hypot(this.alphaPos.x - target.pos.x, this.alphaPos.z - target.pos.z));
      const px = (this.alphaPos.x - target.pos.x) / pushDist;
      const pz = (this.alphaPos.z - target.pos.z) / pushDist;
      this.alphaPos.x += px * 2.1;
      this.alphaPos.z += pz * 2.1;
      this.clampToMap(this.alphaPos, 0.8);
      target.hp = Math.max(1, target.hp - 14);
      target.rig.setHealthBar?.(target.hp / target.maxHp, true);
      const counterDmg = target.def.archetype === 'shotgunner' ? 32 : isBossPre ? 28 : 22;
      this.damageAlphaZ(counterDmg, target.pos);
      this.cameraRig.addShake(0.45);
      sound.playWoodSmash();
      this.pushCallout('GUARD PARRIED! FLANK OR SEND A/B FIRST', 'crimson', 2.2);
      this.emitHUD();
      return;
    }

    // Punchy tactile stealth hit-stop + haptics on clean bites!
    this.hitstopTimer = isStealth ? 0.105 : 0.035;
    triggerHaptic('bite');

    // Modest +12 HP heal ONLY on clean stealth/assisted bites (prevents infinite face-tanking!)
    if (isStealth || isCivilianPre || companionAssisting || target.injured) {
      this.alphaHp = Math.min(this.alphaMaxHp, this.alphaHp + 12);
    }
    this.bioFeedEarned += 1;
    let fedHeroes = 0;
    for (const z of this.zombies) {
      if (!z.alive || !z.active) continue;
      z.hunger = Math.min(100, z.hunger + 22);
      const prevMood = z.mood;
      const heroBase = this.save.heroes?.[z.zClass];
      if (heroBase) {
        const updatedEff = getHeroEffectiveStats({
          ...heroBase,
          hunger: z.hunger,
          level: z.level,
          ravenousUnlocked: z.ravenousUnlocked,
        });
        z.mood = updatedEff.mood;
        z.maxHp = updatedEff.maxHp;
        z.speed = updatedEff.speed;
        z.damage = updatedEff.damage;
        z.blastRadius = updatedEff.blastRadius;
        if (prevMood === 'ravenous' && z.mood !== 'ravenous') {
          z.rig.setHighlighted?.(null);
        }
      } else {
        z.mood = getHeroMood({ hunger: z.hunger, ravenousUnlocked: z.ravenousUnlocked });
      }
      z.hp = Math.min(z.maxHp, z.hp + 18);
      fedHeroes += 1;
    }
    this.callbacks.onCoopAction?.('bite', target.id, target.pos.x, target.pos.y, target.pos.z);

    const isCivilian = target.def.archetype === 'civilian';
    const isBoss =
      target.def.archetype === 'nemesis_dale' || target.def.archetype === 'nemesis_mara';
    const feedSuffix = fedHeroes > 0 ? ' • PACK FED' : ' • +1 MEAT';

    if (target.injured) {
      // Blast-injured human → Legless Crawler!
      this.convertHumanByBite(target, true);
      this.pushCallout(`CRAWLER INFECTED${feedSuffix}`, 'cyan', 2.0);
    } else if (isCivilian || ((isStealth || companionAssisting) && !isBoss)) {
      // 1-hit instant silent conversion on civilians & unaware/flanked guards/snipers!
      this.convertHumanByBite(target, false);
      if (isStealth && (this.blackoutActive || this.missionElapsedSec - this.lastBlackoutTime <= 10)) {
        this.triggerCombo('blackout_ambush', 'BLACKOUT AMBUSH', '+30 XP • DARKNESS TAKEDOWN', 30, '#38bdf8');
      } else if (this.missionElapsedSec - this.lastBreachTime <= 8) {
        this.triggerCombo('wallbreach_flank', 'WALLBREACH FLANK', '+30 XP • BREACH & BITE', 30, '#f97316');
      }
      this.pushCallout(
        wasDropAssassination
          ? `DROP ASSASSINATION${feedSuffix}`
          : isCivilian
            ? `RECRUIT INFECTED${feedSuffix}`
            : `SILENT BITE${feedSuffix}`,
        wasDropAssassination ? 'cyan' : 'emerald',
        1.9
      );
    } else {
      // Front-on alerted combat guard / shotgunner / Nemesis: 48 dmg + floating HP bar + stagger
      target.hp -= 48;
      target.fireCooldown = Math.max(target.fireCooldown, 0.9);
      this.effects.spawnBiteBurst(target.pos, false);
      if (target.hp <= 0) {
        this.convertHumanByBite(target, false);
        this.pushCallout(`DEFENDER INFECTED${feedSuffix}`, 'emerald', 1.9);
      } else {
        target.rig.setHealthBar?.(target.hp / target.maxHp, true);
        this.alertHumanToCombat(target, this.alphaPos);
        this.checkDaleEscapeTrigger(target);
        this.pushCallout(`BITE STAGGER${feedSuffix}`, 'gold', 1.3);
      }
    }

    this.emitHUD();
  }

  private queryCrosshairTarget(forAds: boolean): ShootTarget | null {
    if (this.equippedWeapon === 'none') return null;
    const eyePos = {
      x: this.alphaPos.x,
      y: this.alphaPos.y + this.cameraRig.getEyeHeight(),
      z: this.alphaPos.z,
    };
    const fwd = this.cameraRig.getForwardVector(new THREE.Vector3());
    const humans = this.humans.map((h) => ({
      id: h.id,
      alive: h.alive,
      pos: h.pos,
      archetype: h.def.archetype,
      facingYaw: h.facingYaw,
      shieldBroken: h.shieldBroken,
      injured: h.injured,
      hasClearLOS: this.hasClearLOS(this.alphaPos, h.pos, false),
    }));
    const obstacles: ShootObstacleCandidate[] = [];
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const k = obs.def.kind;
      if (
        k !== 'propane' &&
        k !== 'oil_slick' &&
        k !== 'feral_cage' &&
        k !== 'watchtower' &&
        k !== 'lamp_pole' &&
        k !== 'wall_wood_weak'
      ) {
        continue;
      }
      const losPt = new THREE.Vector3(
        obs.def.x,
        k === 'watchtower' ? 4.4 : k === 'lamp_pole' ? 3.6 : 0.9,
        obs.def.z
      );
      obstacles.push({
        id: obs.def.id,
        kind: k,
        pos: { x: obs.def.x, y: 0, z: obs.def.z },
        destroyed: obs.destroyed,
        powered: obs.powered,
        cageOpened: obs.cageOpened,
        fireTimer: obs.fireTimer,
        hasClearLOS:
          k === 'watchtower' || k === 'lamp_pole'
            ? true
            : this.hasClearLOS(this.alphaPos, losPt, false),
      });
    }
    return findBestCrosshairTarget({
      weaponId: this.equippedWeapon,
      specOverride: getEffectiveWeaponSpec(this.equippedWeapon, this.save.weaponMods),
      isAiming: forAds,
      eyePos,
      forwardDir: fwd,
      humans,
      obstacles,
    });
  }

  public actionShoot(forcedTarget?: ShootTarget | null): void {
    if (this.phase !== 'raid' && this.phase !== 'scout' && this.phase !== 'captured') return;
    if (this.equippedWeapon === 'none' || this.climbState) return;
    if (this.alphaShootCooldown > 0) return;

    const spec = getEffectiveWeaponSpec(this.equippedWeapon, this.save.weaponMods);
    const ammo = this.ammoByWeapon[this.equippedWeapon];
    if (ammo <= 0) {
      sound.playClick();
      this.pushCallout('OUT OF AMMO — LOOT ARMORY', 'gold', 1.4);
      this.emitHUD();
      return;
    }

    this.ammoByWeapon[this.equippedWeapon] = ammo - 1;
    const isShotgun = spec.id === 'shotgun';
    const isFlare = spec.id === 'flare';
    const isSyringe = spec.id === 'syringe';
    const isCrossbow = spec.id === 'crossbow';
    this.alphaShootCooldown = spec.cooldownSec;
    this.alphaAttackTimer = 0.25;
    this.fpsViewmodel.triggerFire();
    this.cameraRig.addRecoil(spec.recoilPitch, (Math.random() - 0.5) * spec.recoilYaw);

    const eyePos = {
      x: this.alphaPos.x,
      y: this.alphaPos.y + this.cameraRig.getEyeHeight(),
      z: this.alphaPos.z,
    };
    const fwd = this.cameraRig.getForwardVector(new THREE.Vector3());
    const muzzleFrom = new THREE.Vector3(
      this.alphaPos.x + fwd.x * 0.45,
      eyePos.y - 0.14,
      this.alphaPos.z + fwd.z * 0.45
    );

    const aimTarget = forcedTarget !== undefined ? forcedTarget : this.queryCrosshairTarget(this.isAiming);
    const isHeadshot = Boolean(aimTarget?.kind === 'human' && aimTarget.isHeadAim);

    let hitPoint: THREE.Vector3;
    if (aimTarget) {
      hitPoint = new THREE.Vector3(aimTarget.pos.x, aimTarget.pos.y, aimTarget.pos.z);
    } else {
      const miss = computeMissPoint(eyePos, fwd, spec.range * 0.85);
      hitPoint = new THREE.Vector3(miss.x, miss.y, miss.z);
    }

    if (isShotgun) {
      sound.playShotgun();
      sound.playShellClink();
      this.cameraRig.addShake(spec.shake);
      this.effects.spawnMuzzleFlash(muzzleFrom, hitPoint, true);
      if (spec.noiseMult > 0.65) {
        this.triggerCompoundAlert(this.alphaPos, 'Shotgun blast in the yard! All units converge!');
      } else {
        this.effects.spawnLureRipple(this.alphaPos);
      }
    } else if (isFlare) {
      sound.playFireWhoosh();
      this.cameraRig.addShake(spec.shake);
      this.effects.spawnMuzzleFlash(muzzleFrom, hitPoint, false);
      this.effects.spawnExplosion(hitPoint);
      this.effects.spawnLureRipple(hitPoint);
      this.triggerComicBurst('IGNITE!', '#fb923c', hitPoint);
      // Ignite oil slicks/propane within 4.2m & blind/lure nearby guards
      for (const o of this.obstacles) {
        if (o.destroyed) continue;
        const d = Math.hypot(o.def.x - hitPoint.x, o.def.z - hitPoint.z);
        if (d <= 4.2) {
          if (o.def.kind === 'oil_slick') this.igniteOilSlick(o);
          else if (o.def.kind === 'propane') this.detonatePropane(o);
        }
      }
      for (const gh of this.humans) {
        if (!gh.alive) continue;
        const d = Math.hypot(gh.pos.x - hitPoint.x, gh.pos.z - hitPoint.z);
        if (d <= 3.8) {
          gh.slowTimer = Math.max(gh.slowTimer, 3.0);
          gh.state = 'panic';
        } else if (d <= 16 && !gh.inWatchtowerId && gh.state === 'patrol') {
          gh.state = 'investigate';
          gh.investigatePos = hitPoint.clone();
          gh.investigateTimer = 5.0;
        }
      }
    } else {
      sound.playPistol();
      sound.playShellClink();
      this.cameraRig.addShake(spec.shake);
      this.effects.spawnMuzzleFlash(muzzleFrom, hitPoint, false);
    }

    // Check if shot hits active reinforcement truck!
    if (this.reinforcementTruck?.isActiveTarget()) {
      const tp = this.reinforcementTruck.getPosition();
      if (Math.hypot(hitPoint.x - tp.x, hitPoint.z - tp.z) <= 3.2) {
        const truckKilled = this.reinforcementTruck.damage(isShotgun ? 55 : 28);
        if (truckKilled) {
          this.effects.spawnExplosion(tp);
          sound.playExplosion();
          this.triggerCombo('truck_ambush', 'TRUCK AMBUSH', '+45 XP • CONVOY STOPPED', 45, '#f97316');
          this.triggerComicBurst('BOOM!', '#f97316', tp);
        }
      }
    }

    if (aimTarget) {
      const obs = aimTarget.obstacleId
        ? this.obstacles.find((o) => o.def.id === aimTarget.obstacleId)
        : undefined;
      if (aimTarget.kind === 'propane' && obs) {
        this.detonatePropane(obs);
        this.pushCallout('PROPANE DETONATED!', 'crimson', 1.8);
        this.triggerComicBurst('BOOM!', '#ef4444', hitPoint);
      } else if (aimTarget.kind === 'oil_slick' && obs) {
        this.igniteOilSlick(obs);
      } else if (aimTarget.kind === 'feral_cage' && obs) {
        this.openFeralCage(obs);
      } else if (aimTarget.kind === 'lamp' && obs) {
        this.shootOutLampPole(obs);
        if (spec.empPayload) this.triggerComicBurst('EMP!', '#c084fc', hitPoint);
      } else if (aimTarget.kind === 'tower' && obs) {
        this.disableWatchtower(obs, 'Someone shot out the tower lamp! Coming down!');
        this.pushCallout('WATCHTOWER BLACKED OUT', 'cyan', 1.9);
      } else if (aimTarget.kind === 'wood' && obs && spec.canBreachWood) {
        this.damageBreakableObstacle(obs, Math.round(90 * spec.armorBreakMult));
        this.triggerComicBurst('SMASH!', '#f97316', hitPoint);
      } else if (aimTarget.kind === 'human' && aimTarget.humanId) {
        const h = this.humans.find((x) => x.id === aimTarget.humanId);
        if (h && h.alive) {
          this.hitMarkerTimer = isHeadshot ? 0.28 : 0.14;
          this.hitMarkerHeadshot = isHeadshot;

          // Berserk Syringe Rifle turns enemy against squadmates for 8s!
          if (isSyringe) {
            h.berserkTimer = 8.0;
            h.state = 'combat';
            h.rig.setHighlighted?.(0xc084fc);
            this.triggerComicBurst('BERSERK!', '#c084fc', h.pos);
            this.pushCallout(`${h.name.toUpperCase()} BERSERK!`, 'cyan', 2.2);
            this.masteryDelta.marksman += 15;
            this.alphaReflex.charge(16);
          } else {
            const bloodyCrit = this.perks.has('bloody_mess') && isHeadshot ? 1.2 : 1.0;
            const masteryMult = isHeadshot ? this.masteryBonuses.headshotMult : 1.0;
            const dmg = Math.round((isHeadshot ? spec.headshotDamage : spec.baseDamage) * bloodyCrit * masteryMult);

            // Alpha Reflex weakpoint specials!
            if (this.alphaReflex.active) {
              if (h.def.archetype === 'officer' && !h.officerRadioCalled) {
                h.officerRadioCalled = true;
                this.triggerComicBurst('RADIO OUT!', '#facc15', h.pos);
                this.pushCallout('RADIO PACK SHATTERED!', 'gold', 2.0);
              } else if (h.def.archetype === 'pyro') {
                this.effects.spawnExplosion(h.pos);
                sound.playExplosion();
                this.triggerComicBurst('DETONATE!', '#f97316', h.pos);
                this.killHumanNoConvert(h);
                for (const other of this.humans) {
                  if (other.alive && other.id !== h.id && other.pos.distanceTo(h.pos) <= 5.5) {
                    this.injureHumanFromBlast(other);
                  }
                }
              } else if (h.def.archetype === 'heavy' && !h.shieldBroken) {
                h.shieldBroken = true;
                h.slowTimer = 5.0;
                this.triggerComicBurst('KNEECAP!', '#38bdf8', h.pos);
                this.pushCallout('SHIELD BREACHED!', 'cyan', 1.8);
              }
            }

            if (isHeadshot && h.alive) {
              this.hitstopTimer = 0.045;
              sound.playHeadshot();
              triggerHaptic('bite');
              this.alphaReflex.charge(18);
              this.masteryDelta.marksman += 18;
              this.triggerComicBurst(isShotgun ? 'BOOM!' : 'HEADSHOT!', '#facc15', h.pos);
              if (isCrossbow) {
                this.ammoByWeapon.crossbow = Math.min(this.maxAmmoByWeapon.crossbow, this.ammoByWeapon.crossbow + 1);
                this.pushCallout('BOLT RECOVERED!', 'cyan', 1.6);
              } else {
                this.pushCallout(isShotgun ? 'CRITICAL BLAST!' : 'SILENT HEADSHOT!', 'gold', 1.9);
              }
              if (spec.sporePayload || this.perks.has('bloody_mess')) {
                for (const other of this.humans) {
                  if (other.alive && other.id !== h.id && other.pos.distanceTo(h.pos) <= 4.8) {
                    other.state = 'panic';
                    other.slowTimer = Math.max(other.slowTimer, 2.5);
                  }
                }
              }
            }

            if (spec.empPayload && h.def.archetype === 'officer') {
              h.officerRadioCalled = true;
            }
            if (spec.armorBreakMult > 1.2 && h.def.archetype === 'heavy') {
              h.shieldBroken = true;
            }

            if (h.alive) {
              if (isShotgun) {
                if (!isHeadshot && !h.injured && h.hp - dmg <= 38 && h.def.archetype !== 'nemesis_mara') {
                  this.injureHumanFromBlast(h);
                } else {
                  this.damageHumanByGunfire(h, dmg, isHeadshot);
                }
                this.effects.spawnBloodDecal(h.pos, false);
                for (const other of this.humans) {
                  if (!other.alive || other.id === h.id) continue;
                  if (other.pos.distanceTo(h.pos) < spec.splashRadius) {
                    this.injureHumanFromBlast(other);
                    this.effects.spawnBloodDecal(other.pos, false);
                  }
                }
              } else {
                this.damageHumanByGunfire(h, dmg, isHeadshot);
                this.effects.spawnBloodDecal(h.pos, false);
              }
            }
          }
        }
      }
    }
    this.fpsViewmodel.setAmmo(
      this.ammoByWeapon[this.equippedWeapon],
      this.maxAmmoByWeapon[this.equippedWeapon]
    );

    this.emitHUD();
  }

  public actionLure(): void {
    if (!this.lureUnlocked) return;
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    if (this.alphaLureCooldown > 0 || this.climbState) return;
    this.alphaLureCooldown = 1.6;
    this.fpsViewmodel.triggerLure();

    const camYaw = this.cameraRig.getForwardYaw();
    const camPitch = this.cameraRig.getPitch();
    const fx = Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const throwDist = THREE.MathUtils.clamp(6.8 + camPitch * 6.5, 4.2, 11.5);
    const tossPos = new THREE.Vector3(
      THREE.MathUtils.clamp(this.alphaPos.x + fx * throwDist, -this.level.mapWidth * 0.47, this.level.mapWidth * 0.47),
      0,
      THREE.MathUtils.clamp(this.alphaPos.z + fz * throwDist, -this.level.mapDepth * 0.47, this.level.mapDepth * 0.47)
    );
    const handPos = new THREE.Vector3(
      this.alphaPos.x + fx * 0.45,
      this.alphaPos.y + this.cameraRig.getEyeHeight() - 0.22,
      this.alphaPos.z + fz * 0.45
    );

    sound.playLure();
    this.effects.spawnLureThrow(handPos, tossPos);

    let closest: HumanEntity | null = null;
    let closestDist = 14.5;
    for (const h of this.humans) {
      if (
        !h.alive ||
        h.injured ||
        h.inWatchtowerId ||
        h.rooftopBuildingId ||
        h.def.archetype === 'civilian' ||
        h.state === 'combat' ||
        h.state === 'escaping'
      ) {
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
      closest.path = [];
      this.triggerBark(closest.name.toUpperCase(), pickRandom(GUARD_LURE_BARKS), 'human', 3.0);
    }
    this.lastLureTime = this.missionElapsedSec;
  }

  /**
   * Unified context interaction: Ladder climb, Armory loot (+2 C4 + ammo + supplies),
   * Alarm disable, Openable Gate, Generator power cut, Supply Cache loot, Plant C4, Propane kick.
   */
  public actionInteract(): void {
    if (this.phase !== 'scout' && this.phase !== 'raid' && this.phase !== 'captured') return;
    if (this.climbState || this.localDowned) return;

    const found = this.findInteractTarget();
    if (!found) return;
    if (found.kind === 'team_up') {
      const hero = this.zombies.find(
        (z) => z.alive && z.active && z.pos.distanceTo(this.alphaPos) <= 4.8
      );
      if (hero) this.executeCompanionTeamUp(hero);
      this.emitHUD();
      return;
    }
    if (found.kind === 'intel_log' && found.obstacle && !found.obstacle.destroyed) {
      found.obstacle.destroyed = true;
      found.obstacle.handle.setDestroyed?.();
      this.discoveredLogId = this.level.loreLogId;
      this.bonusSuppliesLooted += 20;
      this.fogOfWar.revealCircle(this.alphaPos.x, this.alphaPos.z, 22);
      sound.playScan();
      this.triggerComicBurst('INTEL!', '#38bdf8', this.alphaPos);
      this.pushCallout('INTEL RECOVERED — +20 SUPPLIES', 'cyan', 2.6);
      this.triggerBark('ALPHA Z', 'Recovered field dossier. Guard routes marked.', 'alpha', 3.0);
      this.emitHUD();
      return;
    }
    if (found.kind === 'revive_partner') {
      this.partnerDowned = false;
      this.partnerDownedTimer = 0;
      this.partnerHp = Math.max(60, Math.round(this.partnerMaxHp * 0.65));
      sound.playScan();
      this.effects.spawnBiteBurst(this.partnerPos, false);
      this.pushCallout(`${this.partnerCallsign} REVIVED!`, 'cyan', 2.4);
      this.triggerBark('ALPHA Z', 'Get up! Back in the fight!', 'alpha', 2.4);
      this.callbacks.onCoopAction?.(
        'revive',
        'partner',
        this.partnerPos.x,
        this.partnerPos.y,
        this.partnerPos.z
      );
      this.emitHUD();
      return;
    }
    const target = found.obstacle;
    if (!target) return;
    const { kind } = found;

    if (kind === 'ladder') {
      const goingUp = this.alphaPos.y < 1.0;
      const topX = target.def.climbTopPos?.x ?? target.def.x;
      const topZ = target.def.climbTopPos?.z ?? target.def.z;
      const topY = target.def.climbTargetY ?? target.def.h;
      const basePos = new THREE.Vector3(target.def.x, 0, target.def.z);
      const topPos = new THREE.Vector3(topX, topY, topZ);

      this.climbState = {
        goingUp,
        startPos: this.alphaPos.clone(),
        endPos: goingUp ? topPos : basePos,
        progress: 0,
        duration: 0.5,
        facingYaw: Math.atan2(topX - target.def.x, topZ - target.def.z),
      };
      this.sprintToggle = false;
      this.isSprinting = false;
      this.diveTimer = 0;
      sound.playClick();
    } else if (kind === 'armory' && !target.destroyed) {
      target.destroyed = true;
      target.handle.setDestroyed?.();
      this.bonusSuppliesLooted += 15;
      this.hasLootedArmoryOnce = true;
      sound.playScan();
      this.effects.spawnBiteBurst(new THREE.Vector3(target.def.x, 0.7, target.def.z), false);
      const canGrantC4 = this.c4Unlocked || this.save.unlockedFeatures.explosives || this.level.order >= 2;
      if (canGrantC4) {
        this.c4Unlocked = true;
        this.c4Available += 2;
      }
      const canStealPistol =
        !this.unlockedWeapons.includes('pistol') &&
        (this.save.unlockedFeatures.firearms || this.level.order >= 3);
      if (canStealPistol) {
        this.unlockedWeapons.push('pistol');
        this.ammoByWeapon.pistol = 4;
        this.equippedWeapon = 'pistol';
        this.alphaRig.setWeapon?.('pistol');
        this.fpsViewmodel.setWeapon('pistol', true);
        this.fpsViewmodel.setAmmo(4, this.maxAmmoByWeapon.pistol);
        this.callbacks.onWeaponStolen?.('pistol');
        this.pushCallout('SUPPRESSED PISTOL (4 RDS)!', 'gold', 2.6);
        this.triggerBark('ALPHA Z', 'Stole Suppressed .22 Pistol — only 4 rounds. Make headshots or shoot lights.', 'alpha', 4.0);
      } else {
        this.ammoByWeapon.pistol = Math.min(this.maxAmmoByWeapon.pistol, this.ammoByWeapon.pistol + 2);
        this.ammoByWeapon.shotgun = Math.min(this.maxAmmoByWeapon.shotgun, this.ammoByWeapon.shotgun + 1);
        if (this.equippedWeapon !== 'none') {
          this.fpsViewmodel.setAmmo(
            this.ammoByWeapon[this.equippedWeapon],
            this.maxAmmoByWeapon[this.equippedWeapon]
          );
        }
        this.triggerBark(
          'ALPHA Z',
          canGrantC4 ? 'Armory raided: +2 C4, +2 pistol / +1 shell, +15 Supplies.' : 'Armory raided: +2 pistol / +1 shell, +15 Supplies.',
          'alpha',
          3.2
        );
      }
    } else if (kind === 'cache' && !target.destroyed) {
      target.destroyed = true;
      target.handle.setDestroyed?.();
      this.bonusSuppliesLooted += 15;
      if (this.unlockedWeapons.includes('pistol') && this.ammoByWeapon.pistol < this.maxAmmoByWeapon.pistol) {
        this.ammoByWeapon.pistol = Math.min(this.maxAmmoByWeapon.pistol, this.ammoByWeapon.pistol + 1);
        if (this.equippedWeapon === 'pistol') {
          this.fpsViewmodel.setAmmo(this.ammoByWeapon.pistol, this.maxAmmoByWeapon.pistol);
        }
      }
      sound.playScan();
      this.effects.spawnBiteBurst(new THREE.Vector3(target.def.x, 0.5, target.def.z), false);
      this.triggerBark('ALPHA Z', '+15 Supplies (+1 sparse round) looted from cache.', 'alpha', 2.8);
    } else if (kind === 'alarm' && target.alarmActive) {
      target.alarmActive = false;
      target.handle.setGeneratorActive?.(false);
      sound.playGateUnlock();
      this.effects.spawnLureRipple(new THREE.Vector3(target.def.x, 0.2, target.def.z));
      this.triggerBark('ALPHA Z', 'Alarm box wired dead. No reinforcements from this post.', 'alpha', 3.0);
    } else if (kind === 'generator' && target.generatorActive) {
      this.triggerBlackout(target);
    } else if (kind === 'feral_cage' && !target.cageOpened) {
      this.openFeralCage(target);
    } else if (kind === 'gate' && !target.isOpen) {
      this.openGate(target, 'ALPHA Z', 'Gate latch popped open.');
    } else if (kind === 'plant_c4' && this.c4Available > 0) {
      this.c4Available -= 1;
      const c4Mesh = createC4Mesh();
      const c4Pos = new THREE.Vector3(
        THREE.MathUtils.lerp(target.def.x, this.alphaPos.x, 0.35),
        Math.max(0.85, this.alphaPos.y + 0.9),
        THREE.MathUtils.lerp(target.def.z, this.alphaPos.z, 0.35)
      );
      c4Mesh.position.copy(c4Pos);
      c4Mesh.rotation.y = this.alphaFacingYaw;
      this.c4Group.add(c4Mesh);
      this.plantedC4.push({
        mesh: c4Mesh,
        pos: c4Pos,
        targetObstacleId: target.def.id,
      });
      sound.playClick();
      this.triggerBark('ALPHA Z', 'C4 armed. Step clear and detonate.', 'alpha', 2.8);
    } else if (kind === 'propane' && !target.destroyed && target.fuseTimer <= 0) {
      target.fuseTimer = 0.85;
      sound.playClick();
      this.effects.spawnLureRipple(new THREE.Vector3(target.def.x, 0.2, target.def.z));
      this.triggerBark('ALPHA Z', 'Valve cracked—clear the blast radius!', 'alpha', 2.2);
    }

    this.emitHUD();
  }

  /** Backward-compatible alias for actionInteract() */
  public actionSabotage(): void {
    this.actionInteract();
  }

  /**
   * Detonates ALL planted C4 charges: massive blast, destroys weak walls/gates/generators/alarms
   * within 4.5m, marks NavGrid dirty, and blast-injures humans within 5.5m into crawling state!
   */
  public detonateC4(): void {
    if (this.plantedC4.length === 0) return;
    const charges = [...this.plantedC4];
    this.plantedC4 = [];
    this.fpsViewmodel.triggerDetonate();
    this.lastBreachTime = this.missionElapsedSec;
    let c4HitHumans = 0;

    for (const c4 of charges) {
      this.c4Group.remove(c4.mesh);
      this.effects.spawnExplosion(c4.pos);
      sound.playExplosion();
      this.cameraRig.addShake(0.65);

      // Destroy barriers/gates/generators/alarms/propane/cages/oil within 4.8m
      for (const obs of this.obstacles) {
        if (obs.destroyed) continue;
        const d = Math.hypot(obs.def.x - c4.pos.x, obs.def.z - c4.pos.z);
        if (d > 4.8) continue;

        if (obs.def.kind === 'wall_wood_weak' || obs.def.kind === 'crate') {
          obs.destroyed = true;
          obs.hp = 0;
          obs.handle.setDestroyed?.();
          this.effects.spawnWoodShatter(new THREE.Vector3(obs.def.x, 1.0, obs.def.z));
        } else if (obs.def.kind === 'gate' && !obs.isOpen) {
          obs.isOpen = true;
          obs.handle.setGateOpen?.(true);
        } else if (obs.def.kind === 'generator' && obs.generatorActive) {
          this.triggerBlackout(obs);
        } else if (obs.def.kind === 'alarm_post' && obs.alarmActive) {
          obs.alarmActive = false;
          obs.handle.setGeneratorActive?.(false);
        } else if (obs.def.kind === 'propane') {
          this.detonatePropane(obs);
        } else if (obs.def.kind === 'feral_cage' && !obs.cageOpened) {
          this.openFeralCage(obs);
        } else if (obs.def.kind === 'oil_slick') {
          this.igniteOilSlick(obs);
        }
      }

      // Blast-injure living humans within 5.6m, or kill downed infected recruits caught in blast!
      for (const h of this.humans) {
        const d = Math.hypot(h.pos.x - c4.pos.x, h.pos.z - c4.pos.z);
        if (d > 5.6) continue;
        if (!h.alive) {
          if (h.infectedDowned && h.hp > 0) {
            h.hp = 0;
            h.infectedDowned = false;
            h.state = 'dead';
            this.triggerBark('ALPHA Z', 'Blast killed a downed recruit!', 'alert', 2.8);
          }
          continue;
        }
        if (h.inWatchtowerId) this.dropHumanFromWatchtower(h);
        this.injureHumanFromBlast(h);
        c4HitHumans += 1;
      }

      // Mild splash damage if Alpha Z stands too close
      if (Math.hypot(this.alphaPos.x - c4.pos.x, this.alphaPos.z - c4.pos.z) < 3.2) {
        this.damageAlphaZ(20, c4.pos);
      }

      this.triggerCompoundAlert(c4.pos, 'Breach charge! Wall just blew open!');
    }

    if (c4HitHumans > 0 && this.missionElapsedSec - this.lastLureTime <= 9) {
      this.triggerCombo('bait_and_blast', 'BAIT & BLAST', '+25 XP • LURED INTO TRAP', 25, '#facc15');
    }

    this.navGrid.markDirty();
    this.emitHUD();
  }

  public retryFromBlueprint(): void {
    const savedOrders = this.orders.map((o) => ({
      ...o,
      dropPos: { ...o.dropPos },
      targetPos: { ...o.targetPos },
    }));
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
    if (this.outpostCaptured) {
      this.finishCapturedOutpost();
      return;
    }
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

    // v11.0 Alpha Reflex slow-mo (0.22x world time while camera look remains 1:1!)
    const reflexRes = this.alphaReflex.update(rawDt, this.baseAlerted || this.phase === 'raid');

    // Brief 75ms hitstop freeze on visceral Bite takedown for tactile Far Cry punch!
    let simScale =
      this.phase === 'tactical_pause'
        ? 0.1
        : this.phase === 'blueprint' || this.phase === 'defeat' || this.phase === 'victory'
          ? 0.22
          : reflexRes.active
            ? this.alphaReflex.timeScaleWhenActive
            : 1.0;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      simScale *= 0.12;
    }

    const simDt = rawDt * simScale;
    this.animTime += simDt;

    if (this.chainTakedownTimer > 0) this.chainTakedownTimer = Math.max(0, this.chainTakedownTimer - rawDt);
    if (this.sporeCloakTimer > 0) this.sporeCloakTimer = Math.max(0, this.sporeCloakTimer - rawDt);
    if (this.bossTitleTimer > 0) {
      this.bossTitleTimer = Math.max(0, this.bossTitleTimer - rawDt);
      if (this.bossTitleTimer <= 0) this.bossTitleCard = null;
    }
    if (this.comicBurstTimer > 0) {
      this.comicBurstTimer = Math.max(0, this.comicBurstTimer - rawDt);
      if (this.comicBurstTimer <= 0) this.comicBurst = null;
    }
    if (this.reinforcementTruck) {
      this.reinforcementTruck.update(simDt, (sx, sz) => {
        const rd: GuardDef = {
          id: `truck_reinf_${Date.now()}_${Math.floor(Math.random() * 999)}`,
          archetype: 'guard',
          name: 'QRF Trooper',
          patrol: [
            { x: sx, z: sz },
            { x: 0, z: this.level.compoundBounds.maxZ - 4 },
          ],
          visionRange: 13,
          visionHalfAngleDeg: 38,
        };
        const rh = this.spawnHuman(rd);
        this.alertHumanToCombat(rh, this.alphaPos);
        this.humansTotal += 1;
      });
    }

    if (this.phase === 'raid' || this.phase === 'scout' || this.phase === 'go_cinematic') {
      this.missionElapsedSec += rawDt;
    }

    if (this.activeBark && performance.now() >= this.activeBark.expiresAt) {
      this.activeBark = null;
    }
    if (this.barkCooldown > 0) this.barkCooldown = Math.max(0, this.barkCooldown - rawDt);
    if (this.lastHitTimer > 0) {
      this.lastHitTimer = Math.max(0, this.lastHitTimer - rawDt);
      if (this.lastHitTimer <= 0) this.lastHitAngle = null;
    }
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - rawDt);
      if (this.hitMarkerTimer <= 0) this.hitMarkerHeadshot = false;
    }
    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - rawDt);
      if (this.calloutTimer <= 0) this.activeCallout = null;
    }
    if (this.commandBeaconTimer > 0) {
      this.commandBeaconTimer = Math.max(0, this.commandBeaconTimer - rawDt);
      if (this.commandBeaconTimer <= 0) this.commandBeaconPos = null;
    }
    this.lastTouchMode = Boolean(input.touchMode);

    if (this.victoryDelayTimer > 0) {
      this.victoryDelayTimer -= rawDt;
      if (this.victoryDelayTimer <= 0 && !this.outpostCaptured) {
        if (this.level.objectiveMode === 'escape') {
          this.outpostCaptured = true;
          this.captureSaved = true;
          this.completed = true;
          sound.setRainAmbience(false);
          this.callbacks.onMissionComplete(this.buildResultPayload(true, false));
          return;
        }
        this.outpostCaptured = true;
        this.phase = 'captured';
        this.isAiming = false;
        this.aimLocked = false;
        this.aimLockTimer = 0;
        this.cameraRig.setAimMode(false);
        const cb = this.level.compoundBounds;
        const cx = (cb.minX + cb.maxX) * 0.5;
        const cz = (cb.minZ + cb.maxZ) * 0.5;
        this.cameraRig.startCaptureSweep(cx, cz, 2.6);
        sound.playVictory();
        // Surviving infected downed humans rise and join your horde!
        let risenCount = 0;
        for (const h of this.humans) {
          if (h.infectedDowned && h.hp > 0) {
            h.infectedDowned = false;
            h.state = 'dead';
            h.rig.group.visible = false;
            risenCount += 1;
            const zClass: ZombieClass = h.infectedIsCrawler ? 'crawler' : 'normie';
            this.humansBitten += 1;
            if (h.def.archetype === 'civilian') this.civiliansTurned += 1;
            if (h.infectedIsCrawler) this.crawlersCreatedFromBlast += 1;
            this.effects.spawnBiteBurst(h.pos, Boolean(h.infectedIsCrawler));
            this.spawnZombieUnit(zClass, h.pos.clone(), 'start', null, null, true, true);
          }
        }
        this.risenRecruitsCount = risenCount;
        // Highlight remaining unlooted armories & supply caches in bright emerald
        for (const obs of this.obstacles) {
          if (!obs.destroyed && (obs.def.kind === 'armory' || obs.def.kind === 'supply_cache')) {
            obs.handle.setHighlighted(0x4ade80);
          }
        }
        // Hide any lingering sniper laser sights
        for (const line of this.sniperLasers.values()) {
          line.visible = false;
        }
        const lootLeft = this.countRemainingLoot();
        this.triggerBark(
          'ALPHA Z',
          risenCount > 0
            ? `Outpost captured! +${risenCount} joined the horde.`
            : lootLeft > 0
              ? 'Outpost captured! Grab any loot left.'
              : 'Outpost captured! Area secure.',
          'alpha',
          4.2
        );
        this.callbacks.onOutpostCaptured?.(this.buildResultPayload(true, false));
        this.emitHUD();
      }
    }

    if (this.phase === 'blueprint') {
      if (Math.abs(input.moveX) > 0.05 || Math.abs(input.moveY) > 0.05) {
        this.cameraRig.panBlueprint(-input.moveX * rawDt * 420, input.moveY * rawDt * 420);
      }
      this.updatePreviewGhosts(rawDt);
    }

    if (this.phase === 'scout' || this.phase === 'raid' || this.phase === 'captured') {
      const hasCamDrag = Math.abs(input.cameraDeltaX) > 0.001 || Math.abs(input.cameraDeltaY) > 0.001;
      const wantsMove = Math.hypot(input.moveX, input.moveY) > 0.25;
      if (
        this.phase === 'captured' &&
        this.cameraRig.isCaptureSweeping() &&
        this.cameraRig.getCaptureSweepElapsed() >= 0.65 &&
        (hasCamDrag || wantsMove)
      ) {
        this.cameraRig.skipCaptureSweep();
      }
      // Subtle touch aim assist (friction + magnetism) inspired by ethanplusai/zombies
      let frictionScale = 1.0;
      this.aimAssistActive = false;
      if (input.touchMode && this.cameraRig.isFirstPersonActive(this.phase) && this.equippedWeapon !== 'none') {
        const assist = this.computeTouchAimAssist(rawDt, Math.hypot(input.moveX, input.moveY) > 0.1);
        frictionScale = assist.frictionScale;
        this.aimAssistActive = assist.active;
        if (assist.dYaw !== 0 || assist.dPitch !== 0) {
          this.cameraRig.applyAimMagnetism(assist.dYaw, assist.dPitch);
        }
      }
      if (hasCamDrag) {
        this.cameraRig.applyLookDelta(input.cameraDeltaX, input.cameraDeltaY, {
          isTouch: Boolean(input.touchMode),
          dt: rawDt,
          frictionScale,
        });
        this.fpsViewmodel.addLookSway(input.cameraDeltaX, input.cameraDeltaY);
      }
    }

    if (
      this.phase === 'scout' ||
      this.phase === 'raid' ||
      this.phase === 'tactical_pause' ||
      this.phase === 'captured'
    ) {
      this.updateAlphaZ(simDt, input);
    } else {
      const staticState: RigAnimState =
        this.alphaHp <= 0 ? 'dead' : this.isCrouching ? 'crouch' : 'idle';
      this.alphaRig.update(simDt, 0, staticState, this.animTime);
    }

    // Update dissolving roofs (keeping roof OPAQUE when standing ON TOP of it!)
    this.updateBuildings(rawDt);

    this.updateObstacles(simDt);

    if (this.phase !== 'defeat' && this.phase !== 'victory') {
      this.updateHumans(simDt);
    } else {
      for (const h of this.humans) {
        h.rig.update(
          simDt,
          0,
          h.alive ? (h.injured ? 'injured' : 'idle') : h.infectedDowned ? 'infected' : 'dead',
          this.animTime
        );
      }
    }

    // Run Horde AI during raid, pause, cinematic, AND during scout if Alpha Z has live converted zombies!
    const hasActiveZombies = this.zombies.some((z) => z.active);
    if (
      this.phase === 'raid' ||
      this.phase === 'tactical_pause' ||
      this.phase === 'go_cinematic' ||
      this.phase === 'captured' ||
      (this.phase === 'scout' && hasActiveZombies)
    ) {
      this.updateZombies(simDt);
    } else if (this.phase === 'defeat' || this.phase === 'victory') {
      for (const z of this.zombies) {
        if (z.active) {
          z.rig.update(simDt, 0, z.alive ? 'idle' : 'dead', this.animTime);
        }
      }
    }

    // Update Far Cry 3 Bite Reticle
    const biteLock =
      this.phase === 'scout' || this.phase === 'raid' ? this.findBiteTarget() : null;
    if (biteLock) {
      this.biteReticle.update(rawDt, biteLock.human.pos, biteLock.isStealth, true);
    } else {
      this.biteReticle.update(rawDt, this.alphaPos, false, false);
    }

    if (this.coopActive) {
      this.updateCoopRuntime(rawDt);
    }

    // Check organic Bite unlock in Block B Escape prologue when approaching the lone orderly
    if (
      this.level.isPrologueEscape &&
      !this.biteUnlocked &&
      (this.phase === 'scout' || this.phase === 'raid')
    ) {
      for (const h of this.humans) {
        if (!h.alive) continue;
        if (Math.hypot(h.pos.x - this.alphaPos.x, h.pos.z - this.alphaPos.z) <= 6.5) {
          this.biteUnlocked = true;
          sound.playScan();
          this.pushCallout('PREDATOR INSTINCT: BITE UNLOCKED [F]', 'gold', 2.8);
          this.triggerBark('ALPHA Z', 'Hands steady again. Close in and bite to feed.', 'alpha', 3.4);
          break;
        }
      }
    }

    // Pulse escape beacon & check Escape objective completion
    if (this.level.objectiveMode === 'escape' && this.level.escapeZone) {
      const ez = this.level.escapeZone;
      if (this.escapeBeaconRing) {
        const pulse = 1 + Math.sin(this.animTime * 3.6) * 0.08;
        this.escapeBeaconRing.scale.setScalar(pulse);
      }
      if (
        !this.escapeTriggered &&
        (this.phase === 'scout' || this.phase === 'raid') &&
        Math.hypot(this.alphaPos.x - ez.x, this.alphaPos.z - ez.z) <= ez.radius
      ) {
        this.escapeTriggered = true;
        this.phase = 'victory';
        this.victoryDelayTimer = 0.75;
        this.pushCallout('ESCAPED BLOCK B!', 'emerald', 2.4);
        sound.playVictory();
        this.triggerBark('ALPHA Z', 'Clear of the fence. Heading for Haven Creek...', 'alpha', 2.8);
      }
    }

    // Check victory (all humans eliminated or escaped — capture mode only!)
    if (
      this.level.objectiveMode !== 'escape' &&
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
        this.victoryDelayTimer = 0.85;
        sound.playVictory();
        this.triggerBark('ALPHA Z', 'Outpost secured. Securing perimeter...', 'alpha', 2.4);
      }
    }

    if (this.aimOrderSlot) {
      this.updateAimOrderTarget();
    }
    if (this.isLensActive) {
      // Far Cry 3 Binoculars auto-tag enemies & tactical props inside reticle!
      this.fogOfWar.revealCircle(this.alphaPos.x, this.alphaPos.z, 26);
      const camDir = new THREE.Vector3();
      this.cameraRig.getForwardVector(camDir);
      const camP = this.cameraRig.camera.position;
      for (const h of this.humans) {
        if (!h.alive) continue;
        const to = new THREE.Vector3(h.pos.x - camP.x, h.pos.y + 1.1 - camP.y, h.pos.z - camP.z);
        const d = to.length();
        if (d < 52 && to.normalize().dot(camDir) > 0.94) {
          this.fogOfWar.revealCircle(h.pos.x, h.pos.z, 7);
        }
      }
      for (const o of this.obstacles) {
        if (o.destroyed || o.scanned) continue;
        const to = new THREE.Vector3(o.def.x - camP.x, o.def.h * 0.5 - camP.y, o.def.z - camP.z);
        const d = to.length();
        if (d < 52 && to.normalize().dot(camDir) > 0.93) {
          o.scanned = true;
          this.fogOfWar.revealCircle(o.def.x, o.def.z, 6);
        }
      }
    }

    // Camera posture framing + verticality tracking
    const posture: CameraPosture =
      this.diveTimer > 0
        ? 'dive'
        : this.isProne
          ? 'prone'
          : this.isCrouching
            ? 'crouch'
            : this.isSprinting
              ? 'sprint'
              : 'stand';
    const groundYNow = this.getWalkableSurfaceY(this.alphaPos.x, this.alphaPos.z);
    const isGrounded = this.alphaPos.y <= groundYNow + 0.16 && Math.abs(this.alphaVelY) < 0.25;
    this.cameraRig.update(rawDt, this.alphaPos, this.phase, posture, this.lastTouchMode, isGrounded);
    if (this.cameraRig.isFirstPersonActive(this.phase)) {
      const camFwdYaw = this.cameraRig.getForwardYaw();
      this.alphaFacingYaw = Math.atan2(Math.sin(camFwdYaw), -Math.cos(camFwdYaw));
    }
    // Fail-safe weapon + diegetic ammo sync so viewmodel NEVER drifts invisible
    if (this.fpsViewmodel.getTargetWeapon() !== this.equippedWeapon) {
      this.fpsViewmodel.setWeapon(this.equippedWeapon, true);
    }
    if (this.equippedWeapon !== 'none') {
      this.fpsViewmodel.setAmmo(
        this.ammoByWeapon[this.equippedWeapon],
        this.maxAmmoByWeapon[this.equippedWeapon]
      );
    }
    this.fpsViewmodel.setStealthState(
      this.globalSuspicion,
      this.inShadow,
      this.baseAlerted || this.alarmTriggered
    );
    this.fpsViewmodel.setLensActive(this.isLensActive);
    if (this.comboBannerTimer > 0) {
      this.comboBannerTimer = Math.max(0, this.comboBannerTimer - rawDt);
      if (this.comboBannerTimer <= 0) this.activeComboBanner = null;
    }
    this.fpsViewmodel.update(
      rawDt,
      this.lastMoveMag * (this.isSprinting ? 7.6 : this.isCrouching ? 4.4 : 5.6),
      this.isCrouching,
      this.isAiming,
      this.isSprinting
    );
    if (this.cameraRig.didStepThisFrame() && this.cameraRig.isFirstPersonActive(this.phase)) {
      sound.playFootstep?.(this.isCrouching);
    }

    this.focusScratch.copy(this.alphaPos);
    this.updateDynamicSpotlights(this.focusScratch);
    this.updateCampfireLights(this.focusScratch);
    this.lighting.update(rawDt, this.focusScratch);
    this.effects.update(simDt);
    this.fogOfWar.update(rawDt);

    this.emitHUD();
  }

  // =========================================================================
  // Enterable Buildings & Walkable Rooftop Verticality
  // =========================================================================

  private getWalkableSurfaceY(x: number, z: number): number {
    for (const b of this.buildings) {
      if (!b.def.rooftopWalkable) continue;
      const halfW = b.def.w * 0.5 + 0.35;
      const halfD = b.def.d * 0.5 + 0.35;
      if (Math.abs(x - b.def.x) <= halfW && Math.abs(z - b.def.z) <= halfD) {
        return b.def.wallHeight;
      }
    }
    for (const obs of this.obstacles) {
      if (obs.def.kind !== 'watchtower') continue;
      const halfW = obs.def.w * 0.5 + 0.45;
      const halfD = obs.def.d * 0.5 + 0.45;
      if (Math.abs(x - obs.def.x) <= halfW && Math.abs(z - obs.def.z) <= halfD) {
        return obs.towerDeckY;
      }
    }
    return 0;
  }

  private updateBuildings(dt: number): void {
    const forceHideRoofs = this.phase === 'blueprint' || this.phase === 'tactical_pause';
    let insideLabel: string | null = null;
    const rate = 1 - Math.exp(-9.5 * dt);

    for (const b of this.buildings) {
      const halfW = b.def.w * 0.5 + 0.9;
      const halfD = b.def.d * 0.5 + 0.9;
      const inFootprint =
        Math.abs(this.alphaPos.x - b.def.x) <= halfW &&
        Math.abs(this.alphaPos.z - b.def.z) <= halfD;

      const standingOnRoof =
        inFootprint && b.def.rooftopWalkable && this.alphaPos.y >= b.def.wallHeight - 1.0;
      const insideAtGround = inFootprint && this.alphaPos.y < 1.25;

      if (standingOnRoof) {
        insideLabel = `${b.def.label} Roof`;
      } else if (insideAtGround) {
        insideLabel = b.def.label;
      }

      // Keep ceilings & roofs OPAQUE (1.0) in First-Person so interiors look authentic!
      // Only dissolve in overhead Blueprint / Tactical Pause!
      const targetOpacity = forceHideRoofs ? 0.0 : 1.0;
      if (Math.abs(b.currentRoofOpacity - targetOpacity) > 0.005) {
        b.currentRoofOpacity += (targetOpacity - b.currentRoofOpacity) * rate;
        if (Math.abs(b.currentRoofOpacity - targetOpacity) <= 0.01) {
          b.currentRoofOpacity = targetOpacity;
        }
        b.handle.setRoofOpacity(b.currentRoofOpacity);
      }
    }

    this.insideBuildingLabel = insideLabel;
  }

  // =========================================================================
  // Alpha Z — Snappy MGSV Movement, Crouch-Dive, Ladder Climb, Intel Scanning
  // =========================================================================

  private updateAlphaZ(dt: number, input: InputState): void {
    this.alphaAttackTimer = Math.max(0, this.alphaAttackTimer - dt);
    this.alphaShootCooldown = Math.max(0, this.alphaShootCooldown - dt);
    this.alphaLureCooldown = Math.max(0, this.alphaLureCooldown - dt);

    if (input.scanHeld !== this.scanHeld) {
      this.setScanHeld(input.scanHeld);
    }

    // 1. Animated ladder climb
    if (this.climbState) {
      this.climbState.progress = Math.min(
        1,
        this.climbState.progress + dt / this.climbState.duration
      );
      const t = this.climbState.progress;
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.alphaPos.lerpVectors(this.climbState.startPos, this.climbState.endPos, eased);
      this.alphaFacingYaw = this.climbState.facingYaw;
      this.alphaRig.group.position.copy(this.alphaPos);
      this.alphaRig.group.rotation.y = this.alphaFacingYaw;
      this.alphaRig.update(dt, 3.0, 'climb', this.animTime);

      if (this.climbState.progress >= 1) {
        this.alphaPos.copy(this.climbState.endPos);
        this.alphaVelY = 0;
        this.ladderAutoCooldown = 1.45;
        this.climbState = null;
      }
      return;
    }

    // 2. MGSV Crouch-Dive forward burst
    if (this.diveTimer > 0) {
      this.diveTimer = Math.max(0, this.diveTimer - dt);
      const diveFactor = 0.45 + 0.55 * (this.diveTimer / 0.44);
      const diveSpeed = 10.8 * diveFactor;
      this.alphaPos.x += this.diveDirX * diveSpeed * dt;
      this.alphaPos.z += this.diveDirZ * diveSpeed * dt;

      if (this.alphaPos.y < 1.2) {
        this.resolveEntityObstacles(this.alphaPos, 0.44, false, true);
      }
      this.clampToMap(this.alphaPos, 0.8);
      this.updateAlphaElevation(dt);

      this.alphaRig.group.position.copy(this.alphaPos);
      this.alphaRig.group.rotation.y = this.alphaFacingYaw;
      this.alphaRig.update(dt, diveSpeed, 'dive', this.animTime);
      this.isCrouching = true;
      this.isSprinting = false;
      return;
    }

    // 3. Posture resolution: Crouch NEVER ends by itself; full stick while crouched is a crouch-run!
    this.isProne = this.proneToggle;
    this.isCrouching = this.crouchToggle && !this.isProne;

    const yaw = this.cameraRig.getForwardYaw();
    const fwdX = Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = Math.sin(yaw);

    let moveX = rightX * input.moveX + fwdX * input.moveY;
    let moveZ = rightZ * input.moveX + fwdZ * input.moveY;
    const mag = Math.hypot(moveX, moveZ);
    this.lastMoveMag = mag;
    this.cameraRig.applyAutoFollow(dt, input.moveX, input.moveY, mag > 0.15, this.isCrouching || this.isProne);

    const wantsRun = (this.sprintToggle || input.sprintHeld) && mag > 0.15 && this.phase !== 'tactical_pause';
    this.isSprinting = !this.isProne && wantsRun;

    let speed = 0;
    if (mag > 0.05 && this.phase !== 'tactical_pause') {
      const clampedMag = Math.min(1, mag);
      moveX /= mag;
      moveZ /= mag;

      const proneSpeed = 2.4 * this.weakSpeedMult;
      const crouchSpeed = (this.hasQuietStride ? 4.8 : 4.1) * this.weakSpeedMult;
      const crouchRunSpeed = (this.hasQuietStride ? 6.1 : 5.4) * this.weakSpeedMult;
      const jogSpeed = 5.6 * this.weakSpeedMult;
      const sprintSpeed = 7.6 * this.weakSpeedMult;
      const maxSpeed = this.isProne
        ? proneSpeed
        : this.isCrouching
          ? (wantsRun ? crouchRunSpeed : crouchSpeed)
          : this.isSprinting
            ? sprintSpeed
            : jogSpeed;
      speed = maxSpeed * clampedMag;

      this.alphaPos.x += moveX * speed * dt;
      this.alphaPos.z += moveZ * speed * dt;

      // Ground obstacles block when at ground level; skip ground walls when walking across a rooftop!
      if (this.alphaPos.y < 1.2) {
        this.resolveEntityObstacles(this.alphaPos, 0.44, false, this.isCrouching);
      }
      this.clampToMap(this.alphaPos, 0.8);

      if (!this.cameraRig.isFirstPersonActive(this.phase)) {
        const targetYaw = Math.atan2(moveX, moveZ);
        this.alphaFacingYaw = angleLerp(this.alphaFacingYaw, targetYaw, Math.min(1, dt * 14));
      }
    }

    // Rooftop / Watchtower elevation + smooth gravity drop off edges
    if (this.ladderAutoCooldown > 0) {
      this.ladderAutoCooldown = Math.max(0, this.ladderAutoCooldown - dt);
    }
    // Auto-climb when stepping into a ladder (no button required!)
    if (!this.climbState && this.ladderAutoCooldown <= 0 && mag > 0.25 && this.alphaVelY <= 0.1) {
      const elevated = this.alphaPos.y > 1.2;
      for (const obs of this.obstacles) {
        if (obs.destroyed || obs.def.kind !== 'ladder') continue;
        const topY = obs.def.climbTargetY ?? 3.4;
        const topX = obs.def.climbTopPos?.x ?? obs.def.x;
        const topZ = obs.def.climbTopPos?.z ?? obs.def.z;
        if (!elevated) {
          const lx = obs.def.x - this.alphaPos.x;
          const lz = obs.def.z - this.alphaPos.z;
          const dBase = Math.hypot(lx, lz);
          const dirDot = dBase > 0.01 ? (lx * moveX + lz * moveZ) / dBase : 1;
          if (dBase < 1.15 && dirDot > 0.25) {
            this.climbState = {
              goingUp: true,
              progress: 0,
              duration: 0.72,
              facingYaw: Math.atan2(lx, lz),
              startPos: this.alphaPos.clone(),
              endPos: new THREE.Vector3(topX, topY, topZ),
            };
            this.isAiming = false;
            this.aimLocked = false;
            this.aimLockTimer = 0;
            this.cameraRig.setAimMode(false);
            this.crouchToggle = false;
            this.isCrouching = false;
            this.isSprinting = false;
            this.ladderAutoCooldown = 1.45;
            sound.playClick();
            break;
          }
        } else {
          const dTop = Math.hypot(topX - this.alphaPos.x, topZ - this.alphaPos.z);
          const bx = obs.def.x - topX;
          const bz = obs.def.z - topZ;
          const bLen = Math.hypot(bx, bz);
          const exitDot = bLen > 0.01 ? (bx * moveX + bz * moveZ) / bLen : 1;
          if (dTop < 0.85 && exitDot > 0.35) {
            this.climbState = {
              goingUp: false,
              progress: 0,
              duration: 0.72,
              facingYaw: Math.atan2(bx, bz),
              startPos: this.alphaPos.clone(),
              endPos: new THREE.Vector3(obs.def.x, 0, obs.def.z),
            };
            this.isAiming = false;
            this.aimLocked = false;
            this.aimLockTimer = 0;
            this.cameraRig.setAimMode(false);
            this.crouchToggle = false;
            this.isCrouching = false;
            this.isSprinting = false;
            this.ladderAutoCooldown = 1.45;
            sound.playClick();
            break;
          }
        }
      }
    }

    // FPS ADS Scope Aiming: true 3D crosshair lock with SATISFYING AUTO-FIRE ON HEAD AIM!
    if (this.isAiming && this.equippedWeapon !== 'none' && !this.climbState) {
      const spec = getEffectiveWeaponSpec(this.equippedWeapon, this.save.weaponMods);
      if (this.ammoByWeapon[this.equippedWeapon] <= 0) {
        this.isAiming = false;
        this.aimLocked = false;
        this.aimHeadLocked = false;
        this.aimLockTimer = 0;
        this.cameraRig.setAimMode(false);
        this.emitHUD();
      } else {
        const camYaw = this.cameraRig.getForwardYaw();
        this.alphaFacingYaw = Math.atan2(Math.sin(camYaw), -Math.cos(camYaw));
        const scopeTarget = this.queryCrosshairTarget(true);
        const blockedByShield = (() => {
          if (!scopeTarget || scopeTarget.kind !== 'human' || scopeTarget.isHeadAim || !scopeTarget.humanId) {
            return false;
          }
          const hh = this.humans.find((x) => x.id === scopeTarget.humanId);
          return Boolean(
            hh &&
              hh.def.archetype === 'heavy' &&
              evaluateRiotShieldBlock(this.alphaPos, hh.pos, hh.facingYaw, hh.shieldBroken, hh.injured)
          );
        })();
        if (blockedByShield) {
          this.aimLocked = false;
          this.aimHeadLocked = false;
          this.aimLockTimer = 0;
          this.pushCallout('SHIELD — AIM HEAD OR FLANK!', 'gold', 0.9);
        } else if (scopeTarget) {
          this.aimLocked = true;
          this.aimHeadLocked = scopeTarget.isHeadAim;
          const threshold = scopeTarget.isHeadAim ? spec.headAutoLockSec : spec.bodyAutoLockSec;
          this.aimLockThreshold = threshold;
          this.aimLockTimer += dt;
          if (this.aimLockTimer >= threshold && this.alphaShootCooldown <= 0) {
            this.actionShoot(scopeTarget);
            this.aimLockTimer = 0;
          }
        } else {
          this.aimLocked = false;
          this.aimHeadLocked = false;
          this.aimLockTimer = 0;
        }
      }
    } else {
      this.aimLocked = false;
      this.aimHeadLocked = false;
      this.aimLockTimer = 0;
    }

    this.updateAlphaElevation(dt);

    this.alphaRig.group.position.copy(this.alphaPos);
    this.alphaRig.group.rotation.y = this.alphaFacingYaw;

    const surfaceYNow = this.getWalkableSurfaceY(this.alphaPos.x, this.alphaPos.z);
    const isAirborne = this.alphaPos.y > surfaceYNow + 0.18;
    const animState: RigAnimState =
      this.alphaHp <= 0
        ? 'dead'
        : this.alphaAttackTimer > 0
          ? 'attack'
          : isAirborne
            ? 'jump'
            : this.isAiming
              ? 'aim'
              : this.isCrouching
                ? 'crouch'
                : this.isSprinting
                  ? 'sprint'
                  : speed > 0.2
                    ? 'move'
                    : 'idle';
    this.alphaRig.update(dt, speed, animState, this.animTime);

    // High-ground bonus: standing on a rooftop/watchtower auto-tags & reveals across 26m!
    const onHighGround = this.alphaPos.y >= 1.5;
    const revealRadius = this.scanHeld
      ? this.hasTacticalOptics
        ? 30
        : 22
      : onHighGround
        ? 26
        : 12.5;
    this.fogOfWar.revealCircle(this.alphaPos.x, this.alphaPos.z, revealRadius);
    this.recordScannedIntel(revealRadius);

    this.updateScanHighlights();
    this.inShadow = this.computeAlphaInShadow();

    if (this.inShadow && this.alphaHp > 0 && this.alphaHp < this.alphaMaxHp) {
      const regenRate = this.hasRapidClotting ? 6.5 : 3.0;
      this.alphaHp = Math.min(this.alphaMaxHp, this.alphaHp + regenRate * dt);
    }
  }

  private updateAlphaElevation(dt: number): void {
    const surfaceY = this.getWalkableSurfaceY(this.alphaPos.x, this.alphaPos.z);
    if (this.alphaPos.y > 0.02 || this.alphaVelY > 0) {
      if (surfaceY > 0.5 && this.alphaPos.y >= surfaceY - 0.65 && this.alphaPos.y <= surfaceY + 0.35 && this.alphaVelY <= 0) {
        if (this.alphaVelY < -2.2) this.cameraRig.triggerLandingDip(Math.abs(this.alphaVelY));
        this.alphaPos.y = surfaceY;
        this.alphaVelY = 0;
      } else {
        // Walked off roof/tower edge -> smooth gravity drop to ground with landing dust!
        this.alphaVelY -= 22.0 * dt;
        this.alphaPos.y += this.alphaVelY * dt;
        if (this.alphaPos.y <= 0) {
          this.alphaPos.y = 0;
          if (this.alphaVelY < -2.2) this.cameraRig.triggerLandingDip(Math.abs(this.alphaVelY));
          if (this.alphaVelY < -4.5) {
            this.effects.spawnDiveDust(this.alphaPos);
            this.cameraRig.addShake(0.16);
            sound.playLure();
          }
          this.alphaVelY = 0;
          // Resolve cleanly in case landed slightly overlapping a wall edge
          this.resolveEntityObstacles(this.alphaPos, 0.44, false, this.isCrouching);
        }
      }
    } else {
      this.alphaPos.y = 0;
      this.alphaVelY = 0;
    }
  }

  private isNearLowCover(pos: THREE.Vector3, margin: number): boolean {
    if (pos.y > 1.0) return false;
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const k = obs.def.kind;
      if (
        k !== 'hedge' &&
        k !== 'barrier' &&
        k !== 'desk' &&
        k !== 'locker' &&
        k !== 'dumpster' &&
        k !== 'crate' &&
        k !== 'vehicle'
      ) {
        continue;
      }
      const b = obs.aabb;
      const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      if (Math.hypot(pos.x - cx, pos.z - cz) <= margin) {
        return true;
      }
    }
    return false;
  }

  private recordScannedIntel(radius: number): void {
    for (const obs of this.obstacles) {
      if (this.scannedIds.has(obs.def.id)) continue;
      const k = obs.def.kind;
      if (
        k !== 'alarm_post' &&
        k !== 'armory' &&
        k !== 'wall_wood_weak' &&
        k !== 'gate' &&
        k !== 'vent' &&
        k !== 'generator' &&
        k !== 'propane' &&
        k !== 'campfire' &&
        k !== 'ladder'
      ) {
        continue;
      }
      const d = Math.hypot(obs.def.x - this.alphaPos.x, obs.def.z - this.alphaPos.z);
      if (d <= radius) {
        this.scannedIds.add(obs.def.id);
      }
    }

    for (const h of this.humans) {
      if (this.scannedIds.has(h.id)) continue;
      const a = h.def.archetype;
      if (a !== 'sniper' && a !== 'nemesis_dale' && a !== 'nemesis_mara') continue;
      const d = Math.hypot(h.pos.x - this.alphaPos.x, h.pos.z - this.alphaPos.z);
      if (d <= radius) {
        this.scannedIds.add(h.id);
      }
    }
  }

  private buildScannedIntelPins(): ScannedIntelPin[] {
    if (this.phase !== 'blueprint' && this.phase !== 'tactical_pause') {
      return [];
    }

    const pins: ScannedIntelPin[] = [];

    for (const obs of this.obstacles) {
      if (!this.scannedIds.has(obs.def.id)) continue;
      let pinKind: ScannedIntelPin['kind'] | null = null;
      let disabled = obs.destroyed;

      switch (obs.def.kind) {
        case 'alarm_post':
          pinKind = 'alarm';
          disabled = !obs.alarmActive;
          break;
        case 'armory':
          pinKind = 'armory';
          break;
        case 'wall_wood_weak':
          pinKind = 'weak_wall';
          break;
        case 'gate':
          pinKind = 'gate';
          disabled = obs.isOpen;
          break;
        case 'vent':
          pinKind = 'vent';
          break;
        case 'generator':
          pinKind = 'generator';
          disabled = !obs.generatorActive;
          break;
        case 'propane':
          pinKind = 'propane';
          break;
        case 'campfire':
          pinKind = 'campfire';
          break;
        case 'ladder':
          pinKind = 'ladder';
          break;
        default:
          break;
      }
      if (!pinKind) continue;

      this.pinWorldScratch.set(obs.def.x, 1.0, obs.def.z);
      const proj = this.cameraRig.worldToScreen(this.pinWorldScratch);
      if (!proj.visible) continue;

      pins.push({
        id: obs.def.id,
        kind: pinKind,
        label: obs.def.tagLabel ?? pinKind.replace('_', ' ').toUpperCase(),
        x: obs.def.x,
        z: obs.def.z,
        screenX: proj.x,
        screenY: proj.y,
        disabled,
      });
    }

    for (const h of this.humans) {
      if (!this.scannedIds.has(h.id)) continue;
      const isNemesis =
        h.def.archetype === 'nemesis_dale' || h.def.archetype === 'nemesis_mara';
      const pinKind: ScannedIntelPin['kind'] = isNemesis ? 'nemesis' : 'sniper';

      this.pinWorldScratch.set(h.pos.x, h.pos.y + 1.4, h.pos.z);
      const proj = this.cameraRig.worldToScreen(this.pinWorldScratch);
      if (!proj.visible) continue;

      pins.push({
        id: h.id,
        kind: pinKind,
        label: h.name,
        x: h.pos.x,
        z: h.pos.z,
        screenX: proj.x,
        screenY: proj.y,
        disabled: !h.alive,
      });
    }

    return pins;
  }

  private updateScanHighlights(): void {
    const scanRange = this.hasTacticalOptics ? 34 : 24;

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
      else if (obs.def.kind === 'alarm_post' && obs.alarmActive) obs.handle.setHighlighted(0xef4444);
      else if (obs.def.kind === 'armory' || obs.def.kind === 'supply_cache') obs.handle.setHighlighted(0x4ade80);
      else if (obs.def.kind === 'vent' || (obs.def.kind === 'gate' && !obs.isOpen) || obs.def.kind === 'ladder') {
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
        h.rig.setHighlighted?.(
          h.injured
            ? 0x38bdf8
            : h.def.archetype === 'civilian'
              ? 0x4ade80
              : h.state === 'combat'
                ? 0xef4444
                : 0xfacc15
        );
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
    // Crouching right against low cover grants full shadow concealment!
    if (this.isCrouching && this.isNearLowCover(this.alphaPos, 1.5)) {
      return true;
    }

    if (!this.insideBuildingLabel || this.alphaPos.y > 1.2) {
      for (const vf of this.ventFloodlights) {
        if (vf.active && Math.hypot(this.alphaPos.x - vf.target.x, this.alphaPos.z - vf.target.z) < 3.4) {
          return false;
        }
      }

      for (const obs of this.obstacles) {
        if (obs.def.kind !== 'watchtower' || !obs.powered) continue;
        const beamX = obs.def.x + Math.sin(obs.sweepAngle) * 8.2;
        const beamZ = obs.def.z + Math.cos(obs.sweepAngle) * 8.2;
        if (Math.hypot(this.alphaPos.x - beamX, this.alphaPos.z - beamZ) < 3.6) {
          return false;
        }
      }
    }

    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId || h.def.archetype === 'civilian') continue;
      if (this.canHumanSeePoint(h, this.alphaPos, this.isCrouching)) {
        return false;
      }
    }

    return true;
  }

  // =========================================================================
  // Obstacles (Watchtowers, Propane Fuses, Alarms, Gates, Breakables)
  // =========================================================================

  private updateObstacles(dt: number): void {
    const hazardOn = Math.floor(this.animTime * 1.6) % 2 === 0;
    const beaconScale = 0.78 + (Math.sin(this.animTime * 4.4) * 0.5 + 0.5) * 0.5;

    for (const obs of this.obstacles) {
      if (obs.def.kind === 'watchtower' && obs.powered && obs.handle.spotlightPivot) {
        obs.sweepAngle =
          obs.sweepCenter + Math.sin(this.animTime * obs.sweepSpeed) * 0.92;
        obs.handle.spotlightPivot.rotation.y = obs.sweepAngle;
      }

      if (obs.hazardMeshes?.length) {
        for (const m of obs.hazardMeshes) m.visible = hazardOn;
      }
      if (obs.radioBeaconMeshes?.length) {
        for (const m of obs.radioBeaconMeshes) {
          m.scale.setScalar(obs.destroyed || (obs.def.kind === 'alarm_post' && !obs.alarmActive) ? 1 : beaconScale);
        }
      }
      if (obs.captiveSwayObj && !obs.cageOpened) {
        obs.captiveSwayObj.rotation.y = Math.sin(this.animTime * 2.6 + obs.def.x) * 0.25;
        obs.captiveSwayObj.rotation.z = Math.sin(this.animTime * 4.2 + obs.def.z) * 0.08;
      }

      if (obs.def.kind === 'propane' && !obs.destroyed && obs.fuseTimer > 0) {
        obs.fuseTimer -= dt;
        if (obs.fuseTimer <= 0) {
          this.detonatePropane(obs);
        }
      }

      if (obs.def.kind === 'oil_slick' && !obs.destroyed && (obs.fireTimer ?? 0) > 0) {
        obs.fireTimer = Math.max(0, (obs.fireTimer ?? 0) - dt);
        if (obs.oilFireObj) {
          const flk = 0.86 + Math.sin(this.animTime * 19 + obs.def.x) * 0.16;
          obs.oilFireObj.scale.set(1, flk, 1);
        }
        const burnR = Math.max(obs.def.w, obs.def.d) * 0.5 + 0.6;
        for (const h of this.humans) {
          if (!h.alive || h.inWatchtowerId || h.rooftopBuildingId) continue;
          const d = Math.hypot(h.pos.x - obs.def.x, h.pos.z - obs.def.z);
          if (d <= burnR) {
            h.shieldBroken = true;
            h.hp -= 18 * dt;
            if (h.hp <= 0) {
              this.killHumanNoConvert(h);
              if (this.missionElapsedSec - this.lastLureTime <= 9) {
                this.triggerCombo('bait_and_blast', 'BAIT & BLAST', '+25 XP • TORCHED IN OIL FIRE', 25, '#facc15');
              }
            } else {
              h.rig.setHealthBar?.(h.hp / h.maxHp, true);
              if (h.state !== 'panic' && h.state !== 'injured') {
                h.state = 'panic';
                h.path = [];
                this.triggerBark(h.name.toUpperCase(), 'Fire! Get out of the fuel!', 'human', 2.4);
              }
            }
          }
        }
        if (obs.fireTimer <= 0) {
          obs.destroyed = true;
          obs.handle.setDestroyed?.();
        }
      }
    }
  }

  private triggerCombo(
    key: string,
    title: string,
    subtitle: string,
    xp: number,
    color: string
  ): void {
    const last = this.comboCooldowns.get(key) ?? -99;
    if (this.missionElapsedSec - last < 6.0) return;
    this.comboCooldowns.set(key, this.missionElapsedSec);
    this.bonusComboXp += xp;
    this.activeComboBanner = { id: ++this.comboSeq, title, subtitle, color };
    this.comboBannerTimer = 2.6;
    sound.playComboStinger();
    triggerHaptic('combo');
    const cId = key === 'bait_and_blast' ? 'bait_blast' : key;
    if (cId in TAG_COMBOS) {
      this.events.emit('combo_triggered', { id: cId as keyof typeof TAG_COMBOS, title, subtitle, xp, color });
    }
  }

  private triggerBlackout(genObs: ObstacleRuntime): void {
    if (!genObs.generatorActive) return;
    genObs.generatorActive = false;
    genObs.powered = false;
    genObs.handle.setGeneratorActive?.(false);
    this.blackoutActive = true;
    this.lastBlackoutTime = this.missionElapsedSec;
    this.events.emit('blackout', { generatorId: genObs.def.id, x: genObs.def.x, z: genObs.def.z });
    this.lighting.setBlackout(true);
    sound.playPowerDown();
    triggerHaptic('heavy');
    const gPos = new THREE.Vector3(genObs.def.x, 0.3, genObs.def.z);
    this.effects.spawnLureRipple(gPos);
    this.squadBoard.reportDarkenedLight(gPos);

    for (const pid of genObs.def.powersIds ?? []) {
      const tower = this.obstacles.find((o) => o.def.id === pid);
      if (tower) {
        this.disableWatchtower(tower, 'Power died! Breaker tripped!');
      }
    }
    for (const o of this.obstacles) {
      if (o.def.kind === 'lamp_pole' && o.powered && !o.destroyed) {
        const d = Math.hypot(o.def.x - genObs.def.x, o.def.z - genObs.def.z);
        if (d <= 36) {
          o.powered = false;
          o.handle.setGeneratorActive?.(false);
        }
      }
    }
    for (const vf of this.ventFloodlights) {
      vf.active = false;
      vf.cone.setVisible(false);
    }
    this.pushCallout('COMPOUND BLACKOUT! VISION −38%', 'cyan', 2.4);
    this.triggerBark('RADIO', "Power's out! Eyes up, check the perimeter!", 'human', 3.4);
  }

  private openFeralCage(obs: ObstacleRuntime, _byHero?: ZombieEntity): void {
    if (obs.cageOpened || obs.destroyed) return;
    obs.cageOpened = true;
    obs.destroyed = true;
    this.events.emit('cage_opened', { cageId: obs.def.id, x: obs.def.x, z: obs.def.z });
    obs.handle.setGateOpen?.(true);
    this.navGrid.markDirty();
    sound.playPadlockSnap();
    sound.playGoCode();
    triggerHaptic('heavy');

    const spawnPos = new THREE.Vector3(obs.def.x, 0, obs.def.z);
    this.effects.spawnWoodShatter(new THREE.Vector3(obs.def.x, 1.1, obs.def.z));
    this.effects.spawnLureRipple(spawnPos);

    let nearestHuman: HumanEntity | null = null;
    let nearestDist = Infinity;
    let guardsNear10 = false;
    for (const h of this.humans) {
      if (!h.alive || h.inWatchtowerId) continue;
      const d = Math.hypot(h.pos.x - obs.def.x, h.pos.z - obs.def.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestHuman = h;
      }
      if (d <= 10) guardsNear10 = true;
      if (d <= 14 && h.state === 'patrol') {
        h.state = 'investigate';
        h.investigatePos = spawnPos.clone();
        h.investigateTimer = 6.0;
        h.path = [];
      }
    }

    const feral = this.spawnZombieUnit(
      'normie',
      spawnPos,
      'start',
      nearestHuman ? nearestHuman.pos.clone() : null,
      null,
      true,
      true
    );
    feral.isFeralAlly = true;
    feral.callsign = 'FERAL';
    feral.speed *= 1.28;
    feral.frenzyTimer = 15.0;
    if (nearestHuman) {
      feral.aggroHumanId = nearestHuman.id;
    }

    this.pushCallout('FERAL CAGE UNLEASHED!', 'emerald', 2.2);
    this.triggerBark('ALPHA Z', 'Loose feral in the yard—let it tear through them!', 'alpha', 2.8);
    if (guardsNear10) {
      this.triggerCombo('cage_chaos', 'CAGE CHAOS', '+30 XP • FERAL AMBUSH', 30, '#4ade80');
    }
  }

  private igniteOilSlick(obs: ObstacleRuntime): void {
    if (obs.destroyed || (obs.fireTimer ?? 0) > 0) return;
    obs.fireTimer = 12.0;
    obs.handle.setGeneratorActive?.(true);
    this.events.emit('oil_ignited', { oilId: obs.def.id, x: obs.def.x, z: obs.def.z });
    sound.playFireWhoosh();
    const oPos = new THREE.Vector3(obs.def.x, 0.3, obs.def.z);
    this.effects.spawnBiteBurst(oPos, false);
    this.effects.spawnLureRipple(oPos);
    this.pushCallout('OIL SLICK IGNITED!', 'gold', 2.0);

    // Chain-ignite nearby propane & oil slicks within 4.5m!
    for (const other of this.obstacles) {
      if (other.destroyed || other === obs) continue;
      const d = Math.hypot(other.def.x - obs.def.x, other.def.z - obs.def.z);
      if (d > 4.5) continue;
      if (other.def.kind === 'propane') {
        this.detonatePropane(other);
      } else if (other.def.kind === 'oil_slick' && !(other.fireTimer && other.fireTimer > 0)) {
        this.igniteOilSlick(other);
      }
    }

    for (const h of this.humans) {
      if (!h.alive || h.inWatchtowerId) continue;
      const d = Math.hypot(h.pos.x - obs.def.x, h.pos.z - obs.def.z);
      if (d <= 4.5 && (this.missionElapsedSec - this.lastLureTime <= 9 || h.state === 'investigate')) {
        this.triggerCombo('bait_and_blast', 'BAIT & BLAST', '+25 XP • FUEL TRAP', 25, '#facc15');
        break;
      }
    }
  }

  private detonatePropane(obs: ObstacleRuntime): void {
    if (obs.destroyed) return;
    obs.destroyed = true;
    obs.fuseTimer = 0;
    obs.handle.setDestroyed?.();
    this.navGrid.markDirty();

    const origin = new THREE.Vector3(obs.def.x, 0.6, obs.def.z);
    this.effects.spawnExplosion(origin);
    sound.playExplosion();
    this.cameraRig.addShake(0.7);

    const blastRadius = this.perks.has('demo_savant') ? 9.7 : 7.2;
    if (this.reinforcementTruck?.checkBlast(origin, blastRadius, 120)) {
      this.triggerCombo('truck_ambush', 'TRUCK AMBUSH', '+45 XP • CONVOY STOPPED', 45, '#f97316');
      this.triggerComicBurst('BOOM!', '#f97316', this.reinforcementTruck.getPosition());
    }

    let injuredCount = 0;
    for (const h of this.humans) {
      const dist = Math.hypot(h.pos.x - origin.x, h.pos.z - origin.z);
      if (!h.alive) {
        if (h.infectedDowned && h.hp > 0 && dist <= blastRadius) {
          h.hp = 0;
          h.infectedDowned = false;
          h.state = 'dead';
          this.triggerBark('ALPHA Z', 'Propane blast killed a downed recruit!', 'alert', 2.8);
        }
        continue;
      }
      if (dist <= blastRadius) {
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

    for (const other of this.obstacles) {
      if (other.destroyed || other === obs) continue;
      const d = Math.hypot(other.def.x - origin.x, other.def.z - origin.z);
      if (d < 4.8) {
        if (other.def.kind === 'wall_wood_weak' || other.def.kind === 'crate') {
          this.damageBreakableObstacle(other, 999);
        } else if (other.def.kind === 'oil_slick') {
          this.igniteOilSlick(other);
        } else if (other.def.kind === 'feral_cage' && !other.cageOpened) {
          this.openFeralCage(other);
        }
      }
    }

    if (injuredCount > 0 && this.missionElapsedSec - this.lastLureTime <= 9) {
      this.triggerCombo('bait_and_blast', 'BAIT & BLAST', '+25 XP • LURED TO PROPANE', 25, '#facc15');
    }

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
      const dirX = Math.sign(-tower.def.x) || 1;
      const dirZ = Math.sign(-tower.def.z) || 1;
      h.pos.x = tower.def.x + dirX * (tower.def.w * 0.5 + 1.1);
      h.pos.z = tower.def.z + dirZ * (tower.def.d * 0.5 + 1.1);
      this.resolveEntityObstacles(h.pos, 0.42, false, false);
    }
    h.cone.setVisible(!h.injured && h.alive && h.def.archetype !== 'civilian');
    h.rig.group.position.copy(h.pos);
    h.state = 'investigate';
    h.investigatePos = h.pos.clone();
    h.investigateTimer = 4.0;
    h.path = [];
  }

  private openGate(gate: ObstacleRuntime, speaker: string, barkText: string): void {
    if (gate.isOpen) return;
    gate.isOpen = true;
    gate.handle.setGateOpen?.(true);
    this.navGrid.markDirty();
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
      this.navGrid.markDirty();
      this.cameraRig.addShake(0.38);
      if (obs.def.kind === 'wall_wood_weak') {
        this.pushCallout('WALL BREACHED!', 'gold', 2.0);
        this.triggerBark('ALPHA Z', 'Wall down! Pour through the breach!', 'alpha', 2.8);
      }
    }
  }

  private triggerOutpostAlarm(alarmObs: ObstacleRuntime): void {
    if (this.alarmTriggered || !alarmObs.alarmActive) return;
    this.alarmTriggered = true;
    this.baseAlerted = true;
    sound.playAlert();
    this.cameraRig.addShake(0.25);
    this.effects.spawnLureRipple(new THREE.Vector3(alarmObs.def.x, 0.4, alarmObs.def.z));
    if (this.isZeroAlarmMod) {
      this.alphaHp = 0;
      this.phase = 'defeat';
      this.pushCallout('ZERO ALARM MOD FAILED!', 'crimson', 3.0);
      this.emitHUD();
      return;
    }
    this.triggerBark('OUTPOST ALARM', pickRandom(ALARM_TRIGGERED_BARKS), 'alert', 4.4);

    if (this.reinforcementTruck?.trigger()) {
      this.pushCallout('REINFORCEMENT TRUCK INBOUND!', 'crimson', 2.8);
      return;
    }

    if (this.territoryBuffs.trucksBlockedAtHq) {
      this.pushCallout('ROADBLOCK HELD — TRUCK STOPPED!', 'emerald', 2.5);
    }

    // Fallback single perimeter responder when truck is blocked or in tutorial hunts
    const b = this.level.compoundBounds;
    const gate = this.obstacles.find((o) => o.def.kind === 'gate');
    const spawnBaseX = gate ? gate.def.x : 0;
    const spawnBaseZ = Math.min(this.level.mapDepth * 0.44, b.maxZ + 2.5);
    const reinfDef: GuardDef = {
      id: `reinf_${Date.now()}_0`,
      archetype: 'guard',
      name: 'Reserve Guard',
      patrol: [
        { x: spawnBaseX, z: spawnBaseZ },
        { x: alarmObs.def.x, z: alarmObs.def.z },
      ],
      visionRange: 12,
      visionHalfAngleDeg: 36,
    };
    const h = this.spawnHuman(reinfDef);
    this.alertHumanToCombat(h, this.alphaPos);
    this.humansTotal += 1;
  }

  // =========================================================================
  // Human Defender & Living Outpost Civilian AI (A* Powered!)
  // =========================================================================

  private updateHumans(dt: number): void {
    let maxSuspicion = 0;
    let groundAliveCount = 0;
    for (const h of this.humans) {
      if (h.alive && !h.inWatchtowerId && !h.rooftopBuildingId) groundAliveCount++;
    }

    for (const h of this.humans) {
      if (!h.alive) {
        this.hideSniperLaser(h.id);
        h.rig.update(dt, 0, h.infectedDowned ? 'infected' : 'dead', this.animTime);
        continue;
      }

      h.fireCooldown = Math.max(0, h.fireCooldown - dt);
      h.attackAnimTimer = Math.max(0, h.attackAnimTimer - dt);
      h.slowTimer = Math.max(0, h.slowTimer - dt);
      h.pathTimer = Math.max(0, h.pathTimer - dt);

      // Borderlands-style 0.85s Boss / Rare Field Target Title Card on first sight!
      if (
        (h.isRareTarget || h.def.archetype === 'nemesis_dale' || h.def.archetype === 'nemesis_mara') &&
        !h.spottedTitleCard &&
        h.pos.distanceTo(this.alphaPos) <= (this.isLensActive ? 42 : 24) &&
        this.hasClearLOS(this.alphaPos, h.pos, false)
      ) {
        h.spottedTitleCard = true;
        this.showBossTitleCard(
          h.name,
          h.rareTargetTitle ?? (h.def.archetype === 'nemesis_mara' ? 'THE IRON WARDEN' : 'THE QUARANTINE BULLDOG'),
          '#facc15'
        );
      }

      // Berserk Syringe Dart: hit guard turns on squadmates for 8s!
      if (h.berserkTimer && h.berserkTimer > 0) {
        h.berserkTimer = Math.max(0, h.berserkTimer - dt);
        if (h.fireCooldown <= 0) {
          const victim = this.humans.find(
            (o) => o.alive && o.id !== h.id && o.pos.distanceTo(h.pos) <= 14.0
          );
          if (victim) {
            h.facingYaw = Math.atan2(victim.pos.x - h.pos.x, victim.pos.z - h.pos.z);
            h.fireCooldown = Math.max(0.45, h.fireInterval);
            sound.playPistol();
            this.effects.spawnMuzzleFlash(
              new THREE.Vector3(h.pos.x, h.pos.y + 1.35, h.pos.z),
              new THREE.Vector3(victim.pos.x, victim.pos.y + 1.2, victim.pos.z),
              false
            );
            this.damageHumanByGunfire(victim, 26, false);
          }
        }
        h.rig.update(dt, 0, 'aim', this.animTime);
        continue;
      }

      // 3rd-Faction Scavenger Raiders fight nearby military guards too!
      if (h.def.archetype === 'raider' && h.fireCooldown <= 0 && !h.injured) {
        const mil = this.humans.find(
          (o) =>
            o.alive &&
            o.id !== h.id &&
            o.def.archetype !== 'raider' &&
            o.def.archetype !== 'civilian' &&
            o.pos.distanceTo(h.pos) <= 13.0
        );
        if (mil && this.hasClearLOS(h.pos, mil.pos, false)) {
          h.facingYaw = Math.atan2(mil.pos.x - h.pos.x, mil.pos.z - h.pos.z);
          h.fireCooldown = Math.max(0.9, h.fireInterval);
          sound.playPistol();
          this.effects.spawnMuzzleFlash(
            new THREE.Vector3(h.pos.x, h.pos.y + 1.35, h.pos.z),
            new THREE.Vector3(mil.pos.x, mil.pos.y + 1.2, mil.pos.z),
            false
          );
          this.damageHumanByGunfire(mil, 18, false);
        }
      }

      // Comms Officer QRF call (even if alarm boxes are disabled — kill/flank the Officer first!)
      if (
        h.def.archetype === 'officer' &&
        h.state === 'combat' &&
        !h.officerRadioCalled &&
        !h.injured
      ) {
        h.officerRadioTimer = (h.officerRadioTimer ?? 0) + dt;
        if (h.officerRadioTimer >= 4.5 + this.territoryBuffs.officerRadioDelaySec) {
          h.officerRadioCalled = true;
          sound.playAlert();
          this.triggerBark(h.name.toUpperCase(), 'Officer calling in QRF squad!', 'alert', 3.6);
          this.pushCallout('QRF REINFORCEMENTS INBOUND!', 'crimson', 2.4);
          const b = this.level.compoundBounds;
          const gate = this.obstacles.find((o) => o.def.kind === 'gate');
          const baseX = gate ? gate.def.x : 0;
          const baseZ = Math.min(this.level.mapDepth * 0.44, b.maxZ + 2.5);
          (['guard', 'guard'] as HumanArchetype[]).forEach((arch, idx) => {
            const qrf = this.spawnHuman({
              id: `qrf_${Date.now()}_${idx}`,
              archetype: arch,
              name: 'QRF Trooper',
              patrol: [
                { x: baseX + (idx === 0 ? -2.2 : 2.2), z: baseZ },
                { x: h.pos.x, z: h.pos.z },
              ],
              visionRange: 12,
              visionHalfAngleDeg: 38,
            });
            this.alertHumanToCombat(qrf, this.alphaPos);
            this.humansTotal += 1;
          });
        }
      }

      if (h.injured) {
        this.hideSniperLaser(h.id);
        if (h.injuredRing) {
          const p = 1 + Math.sin(this.animTime * 6.0) * 0.14;
          h.injuredRing.scale.setScalar(p);
          h.injuredRing.position.set(h.pos.x, h.pos.y + 0.08, h.pos.z);
        }
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;
        h.rig.update(dt, 0, 'injured', this.animTime);
        continue;
      }

      // ---------------------------------------------------------------------
      // Unarmed Outpost Civilian AI (warms hands at campfire, panics -> runs to alarm_post!)
      // ---------------------------------------------------------------------
      if (h.def.archetype === 'civilian') {
        const seesAlpha = this.canHumanSeePoint(h, this.alphaPos, this.isCrouching);
        const seesZombie = Boolean(this.findVisibleZombieForHuman(h));
        if ((seesAlpha || seesZombie) && h.state !== 'panic') {
          h.state = 'panic';
          h.path = [];
          this.triggerBark('CIVILIAN', pickRandom(CIVILIAN_PANIC_BARKS), 'human', 3.2);
        }

        if (h.state === 'panic') {
          const nearestAlarm = this.findNearestActiveAlarm(h.pos);
          if (nearestAlarm) {
            const alarmPos = new THREE.Vector3(nearestAlarm.def.x, 0, nearestAlarm.def.z);
            const speed = this.followNavPath(h, alarmPos, 4.6, dt, 'human');
            h.rig.group.position.copy(h.pos);
            h.rig.group.rotation.y = h.facingYaw;
            h.rig.update(dt, speed, 'sprint', this.animTime);

            if (Math.hypot(h.pos.x - alarmPos.x, h.pos.z - alarmPos.z) < 2.1) {
              this.triggerOutpostAlarm(nearestAlarm);
              // After tripping alarm, flee away from Alpha Z
              h.investigatePos = new THREE.Vector3(
                THREE.MathUtils.clamp(h.pos.x + (h.pos.x - this.alphaPos.x) * 2, -this.level.mapWidth * 0.42, this.level.mapWidth * 0.42),
                0,
                THREE.MathUtils.clamp(h.pos.z + (h.pos.z - this.alphaPos.z) * 2, -this.level.mapDepth * 0.42, this.level.mapDepth * 0.42)
              );
            }
          } else {
            // No active alarms left — run away from Alpha Z!
            const awayX = h.pos.x - this.alphaPos.x;
            const awayZ = h.pos.z - this.alphaPos.z;
            const len = Math.max(0.1, Math.hypot(awayX, awayZ));
            const fleeGoal = new THREE.Vector3(
              THREE.MathUtils.clamp(h.pos.x + (awayX / len) * 6, -this.level.mapWidth * 0.44, this.level.mapWidth * 0.44),
              0,
              THREE.MathUtils.clamp(h.pos.z + (awayZ / len) * 6, -this.level.mapDepth * 0.44, this.level.mapDepth * 0.44)
            );
            const speed = this.followNavPath(h, fleeGoal, 4.2, dt, 'human');
            h.rig.group.position.copy(h.pos);
            h.rig.group.rotation.y = h.facingYaw;
            h.rig.update(dt, speed, speed > 0.2 ? 'sprint' : 'idle', this.animTime);
          }
          continue;
        }

        // Calm civilian: warm hands near campfire or slow patrol
        const fireObs = h.def.campfireId
          ? this.obstacles.find((o) => o.def.id === h.def.campfireId)
          : null;
        if (fireObs && h.waitTimer > 0) {
          h.waitTimer -= dt;
          h.facingYaw = angleLerp(
            h.facingYaw,
            Math.atan2(fireObs.def.x - h.pos.x, fireObs.def.z - h.pos.z),
            Math.min(1, dt * 5)
          );
          h.rig.group.position.copy(h.pos);
          h.rig.group.rotation.y = h.facingYaw;
          h.rig.update(dt, 0, 'warm_hands', this.animTime);
          continue;
        }

        let moveSpeed = 0;
        const route = h.def.patrol;
        if (route.length > 1) {
          const wp = route[h.patrolIndex % route.length];
          const wpVec = new THREE.Vector3(wp.x, 0, wp.z);
          if (h.pos.distanceTo(wpVec) < 0.75) {
            h.patrolIndex = (h.patrolIndex + 1) % route.length;
            h.waitTimer = fireObs && h.patrolIndex === 0 ? 4.5 : 1.6;
          } else {
            moveSpeed = this.followNavPath(h, wpVec, 1.75, dt, 'human');
          }
        }
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;
        h.rig.update(dt, moveSpeed, moveSpeed > 0.15 ? 'move' : fireObs ? 'warm_hands' : 'idle', this.animTime);
        continue;
      }

      // ---------------------------------------------------------------------
      // Watchtower Sniper / Lookout AI
      // ---------------------------------------------------------------------
      if (h.inWatchtowerId) {
        const tower = this.obstacles.find((o) => o.def.id === h.inWatchtowerId);
        // Note: With climbable watchtower ladders, tower snipers stay up top until power is cut OR
        // all ground guards are cleared & Alpha Z isn't on the tower!
        const alphaOnTower = Math.abs(this.alphaPos.y - h.pos.y) < 1.2 && Math.hypot(this.alphaPos.x - h.pos.x, this.alphaPos.z - h.pos.z) < 4.5;
        if (!tower || (!tower.powered && !alphaOnTower) || (groundAliveCount === 0 && !alphaOnTower && this.phase === 'raid')) {
          this.dropHumanFromWatchtower(h);
          continue;
        }

        h.facingYaw = tower.sweepAngle;
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;

        const beamX = tower.def.x + Math.sin(tower.sweepAngle) * 8.2;
        const beamZ = tower.def.z + Math.cos(tower.sweepAngle) * 8.2;
        const alphaIndoors = this.getContainingBuilding(this.alphaPos) !== null;
        const alphaInBeam =
          !alphaIndoors &&
          Math.hypot(this.alphaPos.x - beamX, this.alphaPos.z - beamZ) < 3.5 &&
          this.hasClearLOS(h.pos, this.alphaPos, this.isCrouching);

        h.activelySpottingAlpha = alphaInBeam;
        if (alphaInBeam) {
          h.suspicion = Math.min(1, h.suspicion + dt * (this.isCrouching ? 0.75 : 1.45));
          maxSuspicion = Math.max(maxSuspicion, h.suspicion);
          if (h.suspicion >= 1) this.onAlphaSpottedByHuman(h);
        } else {
          h.suspicion = Math.max(0, h.suspicion - dt * 0.65);
        }

        if (this.phase === 'raid' || this.baseAlerted || alphaOnTower) {
          const target = this.pickHumanCombatTarget(h, h.fireRange);
          if (target) {
            h.facingYaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z);
            if (tower.handle.spotlightPivot) {
              tower.handle.spotlightPivot.rotation.y = h.facingYaw;
            }
            if (h.fireCooldown <= 0) {
              this.fireHumanWeapon(h, target);
            }
          }
        }

        if (h.def.archetype === 'sniper') {
          this.updateSniperLaser(h, tower.powered || alphaOnTower ? h.visionRange : 0);
        }
        h.rig.update(dt, 0, h.attackAnimTimer > 0 ? 'attack' : 'idle', this.animTime);
        continue;
      }

      // ---------------------------------------------------------------------
      // Rooftop Sniper AI (patrols walkable flat building roof!)
      // ---------------------------------------------------------------------
      if (h.rooftopBuildingId) {
        const seesAlpha = this.canHumanSeePoint(h, this.alphaPos, this.isCrouching);
        h.activelySpottingAlpha = seesAlpha;
        if (seesAlpha) {
          h.suspicion = Math.min(1, h.suspicion + dt * (this.isCrouching ? 0.7 : 1.35));
          maxSuspicion = Math.max(maxSuspicion, h.suspicion);
          if (h.suspicion >= 1) this.onAlphaSpottedByHuman(h);
        } else {
          h.suspicion = Math.max(0, h.suspicion - dt * 0.5);
        }

        let moveSpeed = 0;
        const combatTarget =
          h.state === 'combat' || this.baseAlerted
            ? this.pickHumanCombatTarget(h, h.fireRange)
            : null;

        if (combatTarget) {
          h.cone.setAlert(true);
          h.facingYaw = angleLerp(
            h.facingYaw,
            Math.atan2(combatTarget.pos.x - h.pos.x, combatTarget.pos.z - h.pos.z),
            Math.min(1, dt * 10)
          );
          if (h.fireCooldown <= 0) {
            this.fireHumanWeapon(h, combatTarget);
          }
        } else if (h.def.patrol.length > 1) {
          const wp = h.def.patrol[h.patrolIndex % h.def.patrol.length];
          const dx = wp.x - h.pos.x;
          const dz = wp.z - h.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.5) {
            h.patrolIndex = (h.patrolIndex + 1) % h.def.patrol.length;
          } else {
            const stepDist = Math.min(dist, h.speed * 0.85 * dt);
            h.pos.x += (dx / dist) * stepDist;
            h.pos.z += (dz / dist) * stepDist;
            h.facingYaw = angleLerp(h.facingYaw, Math.atan2(dx, dz), Math.min(1, dt * 8));
            moveSpeed = h.speed * 0.85;
          }
        }
        if (h.def.archetype === 'sniper') {
          this.updateSniperLaser(h, h.visionRange);
        }
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;
        h.rig.update(dt, moveSpeed, h.attackAnimTimer > 0 ? 'attack' : moveSpeed > 0.1 ? 'move' : 'idle', this.animTime);
        continue;
      }

      // ---------------------------------------------------------------------
      // Nemesis Dale Escape AI
      // ---------------------------------------------------------------------
      if (h.state === 'escaping') {
        const escapeTarget = new THREE.Vector3(0, 0, -this.level.mapDepth * 0.45);
        const speed = this.followNavPath(h, escapeTarget, h.speed * 1.45, dt, 'human');
        h.rig.group.position.copy(h.pos);
        h.rig.group.rotation.y = h.facingYaw;
        h.rig.update(dt, speed, 'sprint', this.animTime);

        if (h.pos.distanceTo(escapeTarget) < 2.6) {
          h.alive = false;
          h.escaped = true;
          this.nemesisEscaped = true;
          h.rig.group.visible = false;
          h.cone.setVisible(false);
          h.rig.setHealthBar?.(0, false);
          this.triggerBark(
            'ALPHA Z',
            'Dale vaulted his own hedge and fled for Civic HQ. We will see him again.',
            'alpha',
            4.0
          );
        }
        continue;
      }

      // ---------------------------------------------------------------------
      // Ground Guard / Shotgunner / Pyro / Nemesis AI (Blackboard + Utility Squad AI!)
      // ---------------------------------------------------------------------
      const seesAlpha = this.canHumanSeePoint(h, this.alphaPos, this.isCrouching);
      const distToAlpha = h.pos.distanceTo(this.alphaPos);
      const hearRadius = this.isCrouching
        ? 0
        : this.isSprinting
          ? this.hasQuietStride
            ? 4.2
            : 6.4
          : this.hasQuietStride
            ? 2.2
            : 3.4;
      const hearWeatherMult = WEATHER_PRESETS[this.activeWeather]?.hearingMult ?? 1.0;
      const hearsAlpha =
        this.sporeCloakTimer <= 0 &&
        hearRadius > 0 &&
        distToAlpha < hearRadius * hearWeatherMult &&
        Math.abs(this.alphaPos.y - h.pos.y) < 1.5 &&
        this.hasClearLOS(h.pos, this.alphaPos, false);
      const visibleAlpha = this.sporeCloakTimer <= 0 && seesAlpha;

      h.activelySpottingAlpha = visibleAlpha || hearsAlpha;

      // Interruptible 0.85s Radio Callout wind-up (silencing the guard in time stops compound alert!)
      if (h.radioCalloutTimer && h.radioCalloutTimer > 0) {
        h.radioCalloutTimer -= dt;
        if (h.radioCalloutTimer <= 0) {
          h.radioCalloutTimer = 0;
          this.broadcastGuardRadioAlert(h);
        }
      }

      if (visibleAlpha || hearsAlpha) {
        const distFactor = THREE.MathUtils.clamp(1.25 - distToAlpha / h.visionRange, 0.35, 1.35);
        const coverDamp = this.isCrouching && this.isNearLowCover(this.alphaPos, 1.5) && distToAlpha > 2.2 ? 0.35 : 1.0;
        const crouchMult = this.isCrouching ? 0.55 : this.isSprinting ? 1.4 : 1.1;
        // Shadow strongly slows suspicion buildup (-65% in deep dark)
        const lightSuspMult = 0.35 + this.alphaIllumination * 0.85;
        const perkStealth =
          (this.perks.has('ghost_haven') ? 0.7 : 1.0) *
          (this.perks.has('night_person') && this.activeWeather !== 'golden_hour' ? 0.75 : 1.0) *
          this.masteryBonuses.stealthMult;
        const rate = (this.phase === 'raid' ? 1.85 : 1.15) * distFactor * crouchMult * coverDamp * lightSuspMult * perkStealth;
        h.suspicion = Math.min(1, h.suspicion + dt * rate);

        if (h.suspicion >= 0.38 && h.state === 'patrol') {
          h.state = 'investigate';
          h.investigatePos = new THREE.Vector3(this.alphaPos.x, 0, this.alphaPos.z);
          h.investigateTimer = 5.0;
          h.path = [];
          this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_SUSPICIOUS_BARKS), 'human', 3.0);
        }
        if (h.suspicion >= 1.0) {
          this.squadBoard.reportContact(this.alphaPos, {
            halfW: this.level.mapWidth * 0.44,
            halfD: this.level.mapDepth * 0.44,
          });
          this.onAlphaSpottedByHuman(h);
        }
      } else {
        // FIX: Decay suspicion even when in combat if guard has lost LOS & hearing!
        h.suspicion = Math.max(0, h.suspicion - dt * (h.state === 'combat' ? 0.58 : 0.48));
      }
      if (h.activelySpottingAlpha) {
        maxSuspicion = Math.max(maxSuspicion, h.suspicion);
      }

      const visibleZombie = this.findVisibleZombieForHuman(h);
      let spottedOnlyStealthHero = false;
      if (visibleZombie) {
        if (visibleZombie.zClass === 'crawler') {
          spottedOnlyStealthHero = true;
          if (h.state === 'patrol') {
            h.state = 'investigate';
            h.investigatePos = visibleZombie.pos.clone();
            h.investigateTimer = 4.2;
            h.path = [];
          } else if (h.pos.distanceTo(visibleZombie.pos) < 3.6) {
            h.state = 'combat';
            h.cone.setAlert(true);
            h.rig.setFlashlightColor?.(0xef4444, 3.2);
          }
        } else {
          h.state = 'combat';
          h.cone.setAlert(true);
          h.rig.setFlashlightColor?.(0xef4444, 3.2);
          if (visibleZombie.zClass === 'skittish' && h.pos.distanceTo(visibleZombie.pos) < 6.2) {
            visibleZombie.fleeTimer = Math.max(visibleZombie.fleeTimer, 4.2);
            visibleZombie.fleeFromPos = h.pos.clone();
            visibleZombie.sabotageTimer = 0;
            visibleZombie.path = [];
          }
        }
      }

      let moveSpeed = 0;
      const slowMult = h.slowTimer > 0 ? 0.55 : 1.0;

      if (h.state === 'combat') {
        h.cone.setAlert(true);

        // Coordinated Squad Role 1: Only ONE guard claims the alarm sprint!
        const nearbyAlarm =
          !this.alarmTriggered && !spottedOnlyStealthHero
            ? this.findNearestActiveAlarm(h.pos, 10.5)
            : null;
        if (nearbyAlarm && h.def.archetype === 'guard' && this.squadBoard.tryClaimAlarmRunner(h.id)) {
          const alarmPos = new THREE.Vector3(nearbyAlarm.def.x, 0, nearbyAlarm.def.z);
          moveSpeed = this.followNavPath(h, alarmPos, h.speed * 1.45 * slowMult, dt, 'human');
          if (Math.hypot(h.pos.x - alarmPos.x, h.pos.z - alarmPos.z) < 2.1) {
            this.triggerOutpostAlarm(nearbyAlarm);
            this.squadBoard.releaseGuard(h.id);
          }
        } else {
          const target = this.pickHumanCombatTarget(h, h.fireRange + 5.0);
          if (target) {
            const dist = h.pos.distanceTo(target.pos);
            const toTargetYaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z);
            const hasLos = this.hasClearLOS(h.pos, target.pos, false);
            if (hasLos && target.pos === this.alphaPos) {
              this.squadBoard.reportContact(this.alphaPos, {
                halfW: this.level.mapWidth * 0.44,
                halfD: this.level.mapDepth * 0.44,
              });
            }

            // Coordinated Squad Role 2: Flanker circles ±65° around cover while Suppressors pin!
            const combatPeers = this.humans.filter((x) => x.alive && !x.injured && x.state === 'combat').length;
            const isFlanker =
              h.def.archetype !== 'sniper' &&
              dist > 5.0 &&
              this.squadBoard.tryClaimFlanker(h.id, combatPeers);

            const idealDist =
              h.def.archetype === 'shotgunner' ? 4.8 : h.def.archetype === 'pyro' ? 4.0 : 7.0;

            if (isFlanker) {
              if (!h.announcedFlank) {
                h.announcedFlank = true;
                this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_FLANK_BARKS), 'human', 2.8);
              }
              const flankGoal = this.squadBoard.computeFlankTarget(h.pos, target.pos, {
                halfW: this.level.mapWidth * 0.44,
                halfD: this.level.mapDepth * 0.44,
              });
              moveSpeed = this.followNavPath(h, flankGoal, h.speed * 1.32 * slowMult, dt, 'human');
              if (h.pos.distanceTo(flankGoal) < 2.2) {
                this.squadBoard.flankerId = null;
                h.announcedFlank = false;
              }
            } else if (dist > h.fireRange * 0.9 || !hasLos) {
              moveSpeed = this.followNavPath(h, target.pos, h.speed * 1.25 * slowMult, dt, 'human');
            } else if (dist < idealDist * 0.52) {
              h.facingYaw = angleLerp(h.facingYaw, toTargetYaw, Math.min(1, dt * 11));
              const away = new THREE.Vector3(
                h.pos.x - Math.sin(toTargetYaw) * 2.5,
                0,
                h.pos.z - Math.cos(toTargetYaw) * 2.5
              );
              moveSpeed = this.moveEntityDirect(h.pos, away, h.speed * 0.72 * slowMult, dt, false, false);
            } else {
              h.facingYaw = angleLerp(h.facingYaw, toTargetYaw, Math.min(1, dt * 11));
            }

            if (dist <= h.fireRange && h.fireCooldown <= 0 && hasLos) {
              h.facingYaw = toTargetYaw;
              this.fireHumanWeapon(h, target);
            }
          } else {
            // Lost target -> transition to 3-point LKP expanding flashlight search sweep!
            h.state = 'investigate';
            h.announcedFlank = false;
            const searchPt = this.squadBoard.claimSearchWaypoint(h.id);
            h.investigatePos = searchPt
              ? searchPt.clone()
              : (this.squadBoard.lkpPos?.clone() ?? h.investigatePos ?? new THREE.Vector3(h.pos.x, 0, h.pos.z));
            h.investigateTimer = 4.6;
            h.path = [];
            this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_SEARCH_BARKS), 'human', 2.8);
          }
        }
      } else if (h.state === 'investigate' && h.investigatePos) {
        h.cone.setAlert(h.suspicion >= 0.45);
        const dist = Math.hypot(h.investigatePos.x - h.pos.x, h.investigatePos.z - h.pos.z);
        if (dist > 1.35) {
          moveSpeed = this.followNavPath(h, h.investigatePos, h.speed * 1.12 * slowMult, dt, 'human');
        } else {
          // Wide flashlight cone sweep across corners & cover
          h.facingYaw += Math.sin(this.animTime * 2.8) * dt * 1.65;
          h.investigateTimer -= dt;
          if (h.investigateTimer <= 0) {
            this.squadBoard.markSearchWaypointChecked(h.id);
            if (this.squadBoard.darkenedLightClaimerId === h.id) {
              this.squadBoard.darkenedLightPos = null;
              this.squadBoard.darkenedLightClaimerId = null;
            }
            if (this.squadBoard.missingCheckClaimerId === h.id) {
              this.squadBoard.missingCheckPos = null;
              this.squadBoard.missingCheckClaimerId = null;
            }
            // Grab next unchecked LKP search fan point if LKP is still fresh!
            const nextSweep = this.squadBoard.lkpAge < 16 ? this.squadBoard.claimSearchWaypoint(h.id) : null;
            if (nextSweep) {
              h.investigatePos = nextSweep.clone();
              h.investigateTimer = 3.2;
              h.path = [];
            } else {
              h.state = 'patrol';
              h.investigatePos = null;
              h.path = [];
              h.cone.setAlert(false);
              h.rig.setFlashlightColor?.(0xfde047, 2.8);
            }
          }
        }
      } else {
        // Check SquadBlackboard for darkened lights or missing patrol buddies!
        if (
          this.squadBoard.darkenedLightPos &&
          !this.squadBoard.darkenedLightClaimerId &&
          h.pos.distanceTo(this.squadBoard.darkenedLightPos) < 19.0
        ) {
          this.squadBoard.darkenedLightClaimerId = h.id;
          h.state = 'investigate';
          h.investigatePos = this.squadBoard.darkenedLightPos.clone();
          h.investigateTimer = 5.0;
          h.path = [];
          this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_LIGHT_SABOTAGE_BARKS), 'human', 3.2);
        } else if (
          this.squadBoard.missingCheckPos &&
          !this.squadBoard.missingCheckClaimerId &&
          h.pos.distanceTo(this.squadBoard.missingCheckPos) < 22.0
        ) {
          this.squadBoard.missingCheckClaimerId = h.id;
          h.state = 'investigate';
          h.investigatePos = this.squadBoard.missingCheckPos.clone();
          h.investigateTimer = 4.5;
          h.path = [];
          this.triggerBark(
            h.name.toUpperCase(),
            `Hey—${this.squadBoard.missingCheckName}? You on post? Checking your sector.`,
            'human',
            3.4
          );
        } else {
          h.cone.setAlert(this.baseAlerted);
          const route =
            this.baseAlerted && h.def.alertPatrol && h.def.alertPatrol.length > 0
              ? h.def.alertPatrol
              : h.def.patrol;

          if (route.length > 1) {
            const wp = route[h.patrolIndex % route.length];
            const wpVec = new THREE.Vector3(wp.x, 0, wp.z);
            if (Math.hypot(wpVec.x - h.pos.x, wpVec.z - h.pos.z) < 0.85) {
              h.waitTimer += dt;
              if (h.waitTimer > 1.1) {
                h.waitTimer = 0;
                h.patrolIndex = (h.patrolIndex + 1) % route.length;
                h.path = [];
              }
            } else {
              const patrolSpeed = h.speed * (this.baseAlerted ? 1.12 : 0.92) * slowMult;
              moveSpeed = this.followNavPath(h, wpVec, patrolSpeed, dt, 'human');
            }
          } else {
            h.facingYaw += Math.sin(this.animTime * 1.1 + h.pos.x) * dt * 0.5;
          }
        }
      }

      if (h.state === 'patrol' && h.suspicion < 0.35) {
        for (const body of this.humans) {
          if (body.alive || body.bodyDiscovered || !body.infectedDowned) continue;
          const bDist = h.pos.distanceTo(body.pos);
          if (bDist < 9.5 && this.canHumanSeePoint(h, body.pos, true)) {
            body.bodyDiscovered = true;
            h.state = 'investigate';
            h.investigatePos = new THREE.Vector3(body.pos.x, 0, body.pos.z);
            h.investigateTimer = 6.0;
            h.path = [];
            h.suspicion = Math.max(h.suspicion, 0.48);
            this.triggerBark(h.name.toUpperCase(), 'Man down! Check the shadows!', 'human', 3.2);
            this.pushCallout('BODY DISCOVERED!', 'crimson', 1.9);
            break;
          }
        }
      }

      if (h.def.archetype === 'sniper') {
        this.updateSniperLaser(h, h.visionRange);
      }
      h.rig.group.position.copy(h.pos);
      h.rig.group.rotation.y = h.facingYaw;
      const anim: RigAnimState =
        h.attackAnimTimer > 0 ? 'attack' : moveSpeed > 0.15 ? 'move' : 'idle';
      h.rig.update(dt, moveSpeed, anim, this.animTime);
    }

    // Tick SquadBlackboard + periodic Buddy Check-In if a guard quietly disappeared
    this.squadBoard.tick(dt);
    this.alphaIllumination = this.computePointIllumination(this.alphaPos);
    this.buddyCheckAccum += dt;
    if (this.buddyCheckAccum > 14.0 && !this.outpostCaptured) {
      this.buddyCheckAccum = 0;
      for (const downed of this.humans) {
        if (
          !downed.alive &&
          !downed.buddyMissingReported &&
          downed.def.archetype !== 'civilian' &&
          !downed.inWatchtowerId
        ) {
          downed.buddyMissingReported = true;
          this.squadBoard.reportMissingBuddy(downed.pos, downed.name);
          break;
        }
      }
    }

    // FIX STICKY AWARENESS INDICATOR BUG:
    // Only show directional visibility arc for a LIVING guard ACTIVELY spotting/hearing Alpha Z right now
    // (or actively rising suspicion). Once LOS breaks or the spotting guard dies, arc fades cleanly to 0!
    let topSpotter: HumanEntity | null = null;
    let topSusp = 0.08;
    for (const h of this.humans) {
      if (!h.alive) continue;
      if (!h.activelySpottingAlpha) continue;
      if (h.suspicion > topSusp) {
        topSusp = h.suspicion;
        topSpotter = h;
      }
    }
    if (topSpotter && !this.outpostCaptured) {
      this.awarenessLevel = Math.min(1, topSusp);
      this.awarenessAngle = this.computeRelativeAngle(topSpotter.pos);
    } else {
      this.awarenessLevel = Math.max(0, this.awarenessLevel - dt * 3.8);
      if (this.awarenessLevel <= 0.04) {
        this.awarenessLevel = 0;
        this.awarenessAngle = null;
      }
    }

    // Sync adaptive stealth-tension sub-bass drone
    const tension = this.outpostCaptured
      ? 0
      : Math.max(maxSuspicion, this.baseAlerted ? 0.55 : 0);
    sound.setTensionLevel(tension);

    // Subtle tension heartbeat pulse when stealth suspicion climbs high
    if (maxSuspicion >= 0.45 && !this.baseAlerted && !this.outpostCaptured) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        sound.playHeartbeat(maxSuspicion);
        this.heartbeatTimer = THREE.MathUtils.lerp(0.95, 0.46, (maxSuspicion - 0.45) / 0.55);
      }
    } else {
      this.heartbeatTimer = 0.2;
    }

    this.globalSuspicion = maxSuspicion;
  }

  private findNearestActiveAlarm(from: THREE.Vector3, maxDist = Infinity): ObstacleRuntime | null {
    return findAlarmHelper(this.obstacles, from.x, from.z, maxDist);
  }

  private onAlphaSpottedByHuman(h: HumanEntity): void {
    const wasAlreadyCombat = h.state === 'combat';
    this.alertHumanToCombat(h, this.alphaPos);

    if (!wasAlreadyCombat) {
      // Interruptible 0.85s radio callout window: biting/headshotting the guard stops the broadcast!
      h.radioCalloutTimer = RADIO_CALLOUT_DURATION;
      sound.playRadioSquelch();
      if (h.def.id === 'civ_nemesis_dale_return') {
        this.triggerBark('CAPT. DALE VANCE', DALE_VANCE_BARKS.returnFinale, 'nemesis', 4.4);
      } else if (h.def.archetype === 'nemesis_dale') {
        this.triggerBark('CAPT. DALE VANCE', DALE_VANCE_BARKS.alerted, 'nemesis', 4.0);
      } else if (h.def.archetype === 'nemesis_mara') {
        this.triggerBark('MAJ. MARA KESS', MARA_KESS_BARKS.alerted, 'nemesis', 4.0);
      } else {
        this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_RADIO_CALLOUT_BARKS), 'alert', 2.4);
      }
    }
  }

  private broadcastGuardRadioAlert(h: HumanEntity): void {
    if (!h.alive || h.injured) return;
    if (this.phase === 'scout' && !this.spottedDuringScout) {
      this.spottedDuringScout = true;
    }
    this.baseAlerted = true;
    sound.playAlert();
    this.triggerBark(h.name.toUpperCase(), pickRandom(GUARD_ALERT_BARKS), 'alert', 3.2);

    for (const ally of this.humans) {
      if (!ally.alive || ally.injured || ally.id === h.id) continue;
      if (ally.pos.distanceTo(h.pos) < 15.0) {
        if (ally.def.archetype === 'civilian' && ally.state !== 'panic') {
          ally.state = 'panic';
          ally.path = [];
        } else if (ally.def.archetype !== 'civilian' && ally.state !== 'combat') {
          ally.state = 'investigate';
          const sweepPt = this.squadBoard.claimSearchWaypoint(ally.id);
          ally.investigatePos = sweepPt
            ? sweepPt.clone()
            : new THREE.Vector3(this.alphaPos.x, 0, this.alphaPos.z);
          ally.investigateTimer = 5.5;
          ally.path = [];
        }
      }
    }
  }

  private alertHumanToCombat(h: HumanEntity, threatPos: THREE.Vector3): void {
    if (h.def.archetype === 'civilian') {
      h.state = 'panic';
      h.path = [];
      return;
    }
    h.state = 'combat';
    // Only spike suspicion if actually spotting Alpha Z (keeps awareness arc honest!)
    if (h.activelySpottingAlpha) {
      h.suspicion = 1;
    }
    h.investigatePos = new THREE.Vector3(threatPos.x, 0, threatPos.z);
    h.cone.setAlert(true);
    h.rig.setFlashlightColor?.(0xef4444, 3.2);
  }

  private triggerCompoundAlert(origin: THREE.Vector3, barkText: string): void {
    this.baseAlerted = true;
    sound.playAlert();
    this.triggerBark('WATCH RADIO', barkText, 'alert', 3.6);
    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId || h.state === 'escaping') continue;
      if (h.pos.distanceTo(origin) < 20) {
        if (h.def.archetype === 'civilian') {
          h.state = 'panic';
          h.path = [];
        } else {
          h.state = 'investigate';
          h.investigatePos = new THREE.Vector3(origin.x, 0, origin.z);
          h.investigateTimer = 6.5;
          h.path = [];
        }
      }
    }
  }

  private pickHumanCombatTarget(
    h: HumanEntity,
    maxDist: number
  ): { kind: 'alpha' | 'zombie'; pos: THREE.Vector3; zombie?: ZombieEntity } | null {
    let best: { kind: 'alpha' | 'zombie'; pos: THREE.Vector3; zombie?: ZombieEntity } | null = null;
    let bestScore = Infinity;

    for (const z of this.zombies) {
      if (!z.alive || !z.active) continue;
      const d = h.pos.distanceTo(z.pos);
      if (d > maxDist) continue;
      if (!this.hasClearLOS(h.pos, z.pos, z.zClass === 'crawler' || z.zClass === 'skittish')) continue;
      const stealthBias =
        z.zClass === 'crawler' && d > 4.2
          ? 6.0
          : z.zClass === 'skittish' && d > 5.4
            ? 4.0
            : z.zClass === 'brute'
              ? -2.5
              : 0;
      const score = d + stealthBias;
      if (score < bestScore) {
        bestScore = score;
        best = { kind: 'zombie', pos: z.pos, zombie: z };
      }
    }

    const alphaDist = h.pos.distanceTo(this.alphaPos);
    if (
      !this.localDowned &&
      alphaDist <= maxDist &&
      this.hasClearLOS(h.pos, this.alphaPos, this.isCrouching) &&
      (h.suspicion >= 0.7 || this.canHumanSeePoint(h, this.alphaPos, this.isCrouching))
    ) {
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
    const to = new THREE.Vector3(target.pos.x, target.pos.y + 1.0, target.pos.z);
    const isLoud = h.def.archetype === 'shotgunner' || h.def.archetype === 'pyro';
    this.effects.spawnMuzzleFlash(from, to, isLoud);

    if (h.def.archetype === 'shotgunner') {
      sound.playShotgun();
    } else {
      sound.playPistol();
    }

    // Check stray gunfire crossfire hitting downed infected recruits!
    const segX = to.x - from.x;
    const segZ = to.z - from.z;
    const segLenSq = segX * segX + segZ * segZ;
    if (segLenSq > 0.01) {
      for (const h2 of this.humans) {
        if (h2.alive || !h2.infectedDowned || h2.hp <= 0) continue;
        const t = THREE.MathUtils.clamp(
          ((h2.pos.x - from.x) * segX + (h2.pos.z - from.z) * segZ) / segLenSq,
          0,
          1
        );
        const cx = from.x + segX * t;
        const cz = from.z + segZ * t;
        if (Math.hypot(h2.pos.x - cx, h2.pos.z - cz) <= 1.05) {
          h2.hp -= h.damage;
          if (h2.hp <= 0) {
            h2.hp = 0;
            h2.infectedDowned = false;
            h2.state = 'dead';
            this.triggerBark('ALPHA Z', 'Crossfire killed a downed recruit!', 'alert', 2.8);
          }
        }
      }
    }

    if (target.kind === 'alpha') {
      this.damageAlphaZ(h.damage, h.pos);
    } else if (target.zombie) {
      const z = target.zombie;
      z.hp -= h.damage;
      if (z.zClass === 'skittish') {
        // TWITCH panics and sprints away immediately when shot!
        z.fleeTimer = 4.6;
        z.fleeFromPos = h.pos.clone();
        z.sabotageTimer = 0;
        z.path = [];
      } else if (z.alive && z.hp > 0 && !z.aggroHumanId) {
        // Dumb-but-purposeful: Heroes retaliate against whoever shoots them!
        z.aggroHumanId = h.id;
      }
      if (z.hp <= 0) {
        if (z.zClass === 'kamikaze' && !z.detonated) {
          this.detonateKamikaze(z);
        } else {
          z.alive = false;
          z.hp = 0;
        }
      }
    }
  }

  private damageAlphaZ(amount: number, fromPos?: THREE.Vector3): void {
    if (this.phase === 'defeat' || this.phase === 'victory' || this.phase === 'captured') return;
    if (this.localDowned) return;
    this.alphaHp = Math.max(0, this.alphaHp - amount);
    const angle = this.cameraRig.addDirectionalHit(amount, fromPos, this.alphaPos);
    if (angle !== null) {
      this.lastHitAngle = angle;
      this.lastHitTimer = 0.75;
    }

    if (this.alphaHp <= 0) {
      // In 2P Co-Op with a standing partner, enter 25s bleed-out state so partner can revive!
      if (this.coopActive && this.partnerConnected && !this.partnerDowned) {
        this.localDowned = true;
        this.localDownedTimer = 25;
        this.crouchToggle = true;
        this.isCrouching = true;
        this.isSprinting = false;
        sound.playAlert();
        this.pushCallout('DOWNED! CALL PARTNER FOR REVIVE', 'crimson', 3.4);
        this.triggerBark('ALPHA Z', 'I am hit! Need a hand over here!', 'alert', 3.5);
        this.callbacks.onCoopPing?.('help', this.alphaPos.x, this.alphaPos.y, this.alphaPos.z);
        return;
      }
      this.phase = 'defeat';
      if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
      sound.playDefeat();
      this.triggerBark('ALPHA Z', 'Took too many rounds... pulling back to the garage.', 'alert', 3.8);
    }
  }

  private injureHumanFromBlast(h: HumanEntity): void {
    if (!h.alive) return;
    h.shieldBroken = true;
    h.injured = true;
    h.state = 'injured';
    h.hp = Math.min(h.hp, 24);
    h.cone.setVisible(false);
    h.rig.setFlashlightColor?.(0x38bdf8, 0.4);
    h.rig.setHealthBar?.(h.hp / h.maxHp, true);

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
      mesh.position.set(h.pos.x, h.pos.y + 0.08, h.pos.z);
      this.entityGroup.add(mesh);
      h.injuredRing = mesh;
    }
  }

  private convertHumanByBite(h: HumanEntity, asLeglessCrawler: boolean): void {
    if (!h.alive) return;
    h.alive = false;
    h.activelySpottingAlpha = false;
    h.suspicion = 0;
    h.radioCalloutTimer = 0;
    this.squadBoard.releaseGuard(h.id);
    if (h.isRareTarget && h.rareTargetTrait) {
      this.capturedTrait = h.rareTargetTrait;
      const tName = HERO_TRAITS[h.rareTargetTrait]?.name ?? h.rareTargetTrait;
      this.pushCallout(`TRAIT CAPTURED: ${tName.toUpperCase()}!`, 'gold', 2.8);
    }
    h.infectedDowned = true;
    h.infectedIsCrawler = asLeglessCrawler;
    h.hp = 45;
    h.state = 'infected';
    h.cone.setVisible(false);
    this.hideSniperLaser(h.id);
    h.rig.setHealthBar?.(0, false);
    h.rig.group.visible = true;
    if (h.injuredRing) {
      h.injuredRing.visible = false;
    }

    if (h.def.archetype === 'nemesis_dale' || h.def.archetype === 'nemesis_mara') {
      this.nemesisBitten = true;
    }

    this.effects.spawnBiteBurst(h.pos, asLeglessCrawler);

    if (h.def.archetype === 'nemesis_dale') {
      this.triggerBark('ALPHA Z', 'Form 12-B filed, Dale. Rise when the yard is ours.', 'alpha', 3.6);
    } else if (h.def.archetype === 'nemesis_mara') {
      this.triggerBark('ALPHA Z', 'Containment terminated, Major.', 'alpha', 3.6);
    } else if (this.countInfectedDowned() === 1 && this.level.forceSoloStart) {
      this.triggerBark(
        'ALPHA Z',
        'Infected & downed! Clear the outpost so they rise into your horde.',
        'alpha',
        3.8
      );
    } else if (asLeglessCrawler) {
      this.triggerBark(
        'ALPHA Z',
        'Blast victim infected — will rise as a Legless Crawler.',
        'alpha',
        3.2
      );
    }
  }

  private damageHumanByGunfire(h: HumanEntity, dmg: number, isHeadshot = false): void {
    if (!h.alive) return;
    if (
      !isHeadshot &&
      h.def.archetype === 'heavy' &&
      evaluateRiotShieldBlock(this.alphaPos, h.pos, h.facingYaw, h.shieldBroken, h.injured)
    ) {
      {
        sound.playShieldRicochet();
        triggerHaptic('tick');
        this.effects.spawnWoodShatter(new THREE.Vector3(h.pos.x + Math.sin(h.facingYaw) * 0.45, h.pos.y + 1.1, h.pos.z + Math.cos(h.facingYaw) * 0.45));
        this.pushCallout('SHIELD BLOCKED — FLANK OR BREACH!', 'gold', 1.8);
        this.alertHumanToCombat(h, this.alphaPos);
        return;
      }
    }
    h.hp -= dmg;
    if (h.hp <= 0) {
      this.humansShot += 1;
      this.killHumanNoConvert(h);
    } else {
      h.rig.setHealthBar?.(h.hp / h.maxHp, true);
      this.alertHumanToCombat(h, this.alphaPos);
      this.checkDaleEscapeTrigger(h);
    }
  }

  private killHumanNoConvert(h: HumanEntity): void {
    if (!h.alive) return;
    if (h.isRareTarget && h.rareTargetTrait) {
      this.capturedTrait = h.rareTargetTrait;
      const tName = HERO_TRAITS[h.rareTargetTrait]?.name ?? h.rareTargetTrait;
      this.pushCallout(`TRAIT CAPTURED: ${tName.toUpperCase()}!`, 'gold', 2.8);
    }
    h.alive = false;
    h.activelySpottingAlpha = false;
    h.suspicion = 0;
    h.radioCalloutTimer = 0;
    this.squadBoard.releaseGuard(h.id);
    h.hp = 0;
    h.state = 'dead';
    h.cone.setVisible(false);
    this.hideSniperLaser(h.id);
    h.rig.setHealthBar?.(0, false);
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
      h.path = [];
      this.triggerBark('CAPT. DALE VANCE', DALE_VANCE_BARKS.escaping, 'nemesis', 4.2);
    }
  }

  // =========================================================================
  // 5-Hero Specialist Pack AI (A* NavGrid Powered — Dumb-but-Purposeful!)
  // =========================================================================

  private updateZombies(dt: number): void {
    const b = this.level.compoundBounds;

    for (const z of this.zombies) {
      if (!z.active) continue;

      if (!z.alive) {
        z.rig.update(dt, 0, 'dead', this.animTime);
        continue;
      }

      z.attackCooldown = Math.max(0, z.attackCooldown - dt);
      z.attackAnimTimer = Math.max(0, z.attackAnimTimer - dt);
      z.frenzyTimer = Math.max(0, z.frenzyTimer - dt);
      z.fleeTimer = Math.max(0, z.fleeTimer - dt);
      z.pathTimer = Math.max(0, z.pathTimer - dt);

      // Drop smoothly if converted on a rooftop and steps off the edge
      if (z.pos.y > 0.05) {
        const surfY = this.getWalkableSurfaceY(z.pos.x, z.pos.z);
        if (surfY > 0.5 && z.pos.y >= surfY - 0.6) {
          z.pos.y = surfY;
          z.velY = 0;
        } else {
          z.velY -= 20 * dt;
          z.pos.y = Math.max(0, z.pos.y + z.velY * dt);
          if (z.pos.y <= 0) z.velY = 0;
        }
      }

      const isCrawler = z.zClass === 'crawler';
      const isTwitch = z.zClass === 'skittish';
      const isBrute = z.zClass === 'brute';
      const isBoomer = z.zClass === 'kamikaze';
      const speedMult = z.frenzyTimer > 0 ? 1.24 : 1.0;

      // 1. VENT (Crawler): slips vents & unlatches linked gates silently!
      if (isCrawler) {
        for (const obs of this.obstacles) {
          if (obs.def.kind === 'vent') {
            const dVent = Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z);
            if (dVent < 2.2) {
              for (const gate of this.obstacles) {
                if (
                  gate.def.kind === 'gate' &&
                  !gate.isOpen &&
                  gate.def.linkedVentId === obs.def.id
                ) {
                  this.openGate(
                    gate,
                    z.callsign,
                    `${z.callsign} slipped the vent and popped the security gate!`
                  );
                }
              }
            }
          } else if (obs.def.kind === 'gate' && !obs.isOpen) {
            const dGate = Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z);
            if (dGate < 2.4) {
              this.openGate(obs, z.callsign, `${z.callsign} unlatched the gate from inside!`);
            }
          }
        }
      }

      // 2. TWITCH (Scared Saboteur): flees when threatened; disables generators, alarms & lamp poles!
      if (isTwitch) {
        if (z.fleeTimer > 0 && z.fleeFromPos) {
          const dx = z.pos.x - z.fleeFromPos.x;
          const dz = z.pos.z - z.fleeFromPos.z;
          const len = Math.max(0.01, Math.hypot(dx, dz));
          const away = new THREE.Vector3(
            THREE.MathUtils.clamp(z.pos.x + (dx / len) * 6.0, -this.level.mapWidth * 0.45, this.level.mapWidth * 0.45),
            0,
            THREE.MathUtils.clamp(z.pos.z + (dz / len) * 6.0, -this.level.mapDepth * 0.45, this.level.mapDepth * 0.45)
          );
          const moveSpeed = this.followNavPath(z, away, z.speed * 1.28, dt, z.zClass);
          this.applyZombieSeparation(z, dt);
          z.rig.group.position.copy(z.pos);
          z.rig.group.rotation.y = z.facingYaw;
          z.rig.update(dt, moveSpeed, moveSpeed > 0.12 ? 'move' : 'idle', this.animTime);
          continue;
        }

        const sabTarget = this.findSabotageTarget(z);
        if (sabTarget) {
          const sPos = new THREE.Vector3(sabTarget.def.x, 0, sabTarget.def.z);
          const dist = Math.hypot(sPos.x - z.pos.x, sPos.z - z.pos.z);
          const reach = Math.max(sabTarget.def.w, sabTarget.def.d) * 0.5 + 1.55;
          if (dist <= reach) {
            z.facingYaw = angleLerp(
              z.facingYaw,
              Math.atan2(sPos.x - z.pos.x, sPos.z - z.pos.z),
              Math.min(1, dt * 10)
            );
            z.sabotageTimer += dt;
            if (z.sabotageTimer >= 1.05) {
              z.sabotageTimer = 0;
              this.sabotageEquipmentByHero(z, sabTarget);
              if (z.targetObstacleId === sabTarget.def.id) {
                z.targetObstacleId = null;
                z.orderTarget = null;
              }
            }
            z.rig.group.position.copy(z.pos);
            z.rig.group.rotation.y = z.facingYaw;
            z.rig.update(dt, 0, 'attack', this.animTime);
            continue;
          } else {
            const moveSpeed = this.followNavPath(z, sPos, z.speed * speedMult, dt, z.zClass);
            this.applyZombieSeparation(z, dt);
            z.rig.group.position.copy(z.pos);
            z.rig.group.rotation.y = z.facingYaw;
            z.rig.update(dt, moveSpeed, moveSpeed > 0.12 ? 'move' : 'idle', this.animTime);
            continue;
          }
        }
      }

      // 3. BRUCE (Heavy Breacher): immediately raises compound alarm upon entry, smashes barriers/walls/crates!
      if (isBrute) {
        const insideCompound =
          z.pos.x >= b.minX - 1.2 &&
          z.pos.x <= b.maxX + 1.2 &&
          z.pos.z >= b.minZ - 1.2 &&
          z.pos.z <= b.maxZ + 1.2;
        if (insideCompound && !z.alarmAnnounced) {
          z.alarmAnnounced = true;
          this.alarmTriggered = true;
          sound.playGoCode();
          this.triggerCompoundAlert(
            z.pos,
            'HEAVY BREACHER IN THE YARD — SOUND ALL ALARMS!'
          );
          this.pushCallout(`${z.callsign} STOMPED IN — ALARM RAISED!`, 'crimson', 2.8);
        }

        const breakable = this.findBruteBreakableTarget(z);
        if (breakable) {
          const bPos = new THREE.Vector3(breakable.def.x, 0, breakable.def.z);
          const dist = Math.hypot(bPos.x - z.pos.x, bPos.z - z.pos.z);
          const reach = Math.max(breakable.def.w, breakable.def.d) * 0.5 + 1.55;
          if (dist <= reach) {
            z.facingYaw = angleLerp(
              z.facingYaw,
              Math.atan2(bPos.x - z.pos.x, bPos.z - z.pos.z),
              Math.min(1, dt * 10)
            );
            if (z.attackCooldown <= 0) {
              z.attackCooldown = 0.85;
              z.attackAnimTimer = 0.45;
              this.lastBreachTime = this.missionElapsedSec;
              if (breakable.def.kind === 'feral_cage') {
                this.openFeralCage(breakable, z);
              } else {
                this.damageBreakableObstacle(breakable, z.damage * 1.45);
              }
            }
            z.rig.group.position.copy(z.pos);
            z.rig.group.rotation.y = z.facingYaw;
            z.rig.update(dt, 0, 'attack', this.animTime);
            continue;
          }
        }
      }

      // 4. BOOMER (Kamikaze Detonator): blasts guard clusters, barriers, or arrival target!
      if (isBoomer && !z.detonated) {
        let nearbyHumans = 0;
        let closestHumanDist = Infinity;
        for (const h of this.humans) {
          if (!h.alive || h.inWatchtowerId) continue;
          const d = Math.hypot(h.pos.x - z.pos.x, h.pos.z - z.pos.z);
          if (d < closestHumanDist) closestHumanDist = d;
          if (d <= 2.4) nearbyHumans += 1;
        }
        const arrivedAtOrder =
          z.orderTarget !== null &&
          Math.hypot(z.orderTarget.x - z.pos.x, z.orderTarget.z - z.pos.z) < 2.2;
        const nearBreakableTarget =
          z.targetObstacleId !== null &&
          this.obstacles.some(
            (o) =>
              o.def.id === z.targetObstacleId &&
              !o.destroyed &&
              Math.hypot(o.def.x - z.pos.x, o.def.z - z.pos.z) < 2.5
          );
        if (
          nearbyHumans >= 2 ||
          closestHumanDist <= 1.55 ||
          nearBreakableTarget ||
          (arrivedAtOrder && closestHumanDist <= 4.8)
        ) {
          this.detonateKamikaze(z);
          continue;
        }
      }

      // 5. Dumb-but-purposeful targeting: move to orderTarget & only attack in response or close proximity!
      let targetHuman: HumanEntity | null = null;
      if (!isTwitch && z.aggroHumanId) {
        const found = this.humans.find((h) => h.id === z.aggroHumanId && h.alive && !h.inWatchtowerId);
        if (found) targetHuman = found;
        else z.aggroHumanId = null;
      }

      const headingToLockedVent =
        isCrawler &&
        z.targetObstacleId &&
        this.obstacles.some(
          (o) =>
            o.def.id === z.targetObstacleId &&
            (o.def.kind === 'vent' || (o.def.kind === 'gate' && !o.isOpen))
        );

      const proximityRadius = z.mood === 'ravenous' ? 6.5 : 4.5;
      if (!isTwitch && !targetHuman && !headingToLockedVent) {
        targetHuman = this.findNearestLivingHuman(z.pos, true, proximityRadius);
      }

      if (z.orderTarget && Math.hypot(z.orderTarget.x - z.pos.x, z.orderTarget.z - z.pos.z) < 1.6) {
        z.orderTarget = null;
        z.targetObstacleId = null;
        z.path = [];
      }

      let moveSpeed = 0;

      if (targetHuman) {
        const dist = Math.hypot(targetHuman.pos.x - z.pos.x, targetHuman.pos.z - z.pos.z);
        const meleeReach = isBrute ? 1.85 : 1.5;

        if (dist <= meleeReach && Math.abs(targetHuman.pos.y - z.pos.y) < 1.4) {
          z.facingYaw = angleLerp(
            z.facingYaw,
            Math.atan2(targetHuman.pos.x - z.pos.x, targetHuman.pos.z - z.pos.z),
            Math.min(1, dt * 12)
          );
          if (z.attackCooldown <= 0) {
            z.attackCooldown = isBrute ? 1.05 : 0.82;
            z.attackAnimTimer = 0.35;
            this.zombieAttackHuman(z, targetHuman);
          }
        } else {
          moveSpeed = this.followNavPath(z, targetHuman.pos, z.speed * speedMult, dt, z.zClass);
        }
      } else if (z.orderTarget) {
        moveSpeed = this.followNavPath(z, z.orderTarget, z.speed * speedMult, dt, z.zClass);
      } else {
        // After finishing order, stay near Cole (or hold) unless a threat is within proximityRadius
        if (Math.hypot(this.alphaPos.x - z.pos.x, this.alphaPos.z - z.pos.z) > 3.2) {
          moveSpeed = this.followNavPath(z, this.alphaPos, z.speed, dt, z.zClass);
        }
      }

      this.applyZombieSeparation(z, dt);

      z.rig.group.position.copy(z.pos);
      z.rig.group.rotation.y = z.facingYaw;
      const anim: RigAnimState =
        z.attackAnimTimer > 0 ? 'attack' : moveSpeed > 0.12 ? 'move' : 'idle';
      z.rig.update(dt, moveSpeed, anim, this.animTime);
    }
  }

  private findSabotageTarget(z: ZombieEntity): ObstacleRuntime | null {
    return findSabTargetHelper(z, this.obstacles);
  }

  private sabotageEquipmentByHero(z: ZombieEntity, obs: ObstacleRuntime): void {
    const pos = new THREE.Vector3(obs.def.x, 0.5, obs.def.z);
    sound.playGateUnlock();
    this.effects.spawnLureRipple(pos);

    if (obs.def.kind === 'generator' && obs.generatorActive) {
      this.triggerBlackout(obs);
      this.triggerBark(z.callsign, 'Generator shorted out. Spotlights dark!', 'alpha', 2.8);
    } else if (obs.def.kind === 'alarm_post' && obs.alarmActive) {
      obs.alarmActive = false;
      obs.handle.setGeneratorActive?.(false);
      this.pushCallout(`${z.callsign} WIRED ALARM DEAD!`, 'cyan', 2.4);
      this.triggerBark(z.callsign, 'Alarm box snipped silently.', 'alpha', 2.6);
    } else if (obs.def.kind === 'lamp_pole' && obs.powered) {
      obs.powered = false;
      obs.destroyed = true;
      obs.handle.setDestroyed?.();
      this.pushCallout(`${z.callsign} KILLED A YARD LAMP!`, 'cyan', 2.0);
    }
    this.emitHUD();
  }

  private detonateKamikaze(z: ZombieEntity): void {
    if (z.detonated) return;
    z.detonated = true;
    z.alive = false;
    z.hp = 0;

    const blastPos = z.pos.clone();
    const radius = Math.max(4.4, z.blastRadius || 5.2);
    this.effects.spawnExplosion(blastPos);
    sound.playExplosion();
    this.cameraRig.addShake(0.75);
    this.pushCallout(`${z.callsign} DETONATED!`, 'crimson', 2.6);

    // Destroy weak walls, barriers, crates, alarms, generators & chain propane
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const d = Math.hypot(obs.def.x - blastPos.x, obs.def.z - blastPos.z);
      if (d > radius * 0.9) continue;
      if (
        obs.def.kind === 'wall_wood_weak' ||
        obs.def.kind === 'crate' ||
        obs.def.kind === 'barrier'
      ) {
        obs.destroyed = true;
        obs.hp = 0;
        obs.handle.setDestroyed?.();
        this.effects.spawnWoodShatter(new THREE.Vector3(obs.def.x, 1.0, obs.def.z));
      } else if (obs.def.kind === 'gate' && !obs.isOpen) {
        obs.isOpen = true;
        obs.handle.setGateOpen?.(true);
      } else if (obs.def.kind === 'alarm_post' && obs.alarmActive) {
        obs.alarmActive = false;
        obs.handle.setGeneratorActive?.(false);
      } else if (obs.def.kind === 'propane') {
        this.detonatePropane(obs);
      }
    }

    // Blast all living humans inside radius
    for (const h of this.humans) {
      if (!h.alive) continue;
      const d = Math.hypot(h.pos.x - blastPos.x, h.pos.z - blastPos.z);
      if (d > radius) continue;
      if (h.inWatchtowerId) this.dropHumanFromWatchtower(h);
      const dmg = d < radius * 0.65 ? z.damage * 1.15 : z.damage * 0.72;
      h.hp -= dmg;
      if (h.hp <= 0) {
        this.heroKills.kamikaze += 1;
        this.killHumanNoConvert(h);
      } else {
        this.injureHumanFromBlast(h);
      }
    }

    // Friendly-fire hazard if Cole stands too close to Boomer!
    if (Math.hypot(this.alphaPos.x - blastPos.x, this.alphaPos.z - blastPos.z) < 4.2) {
      this.damageAlphaZ(28, blastPos);
    }

    this.triggerCompoundAlert(blastPos, 'BIO-BLAST IN THE COMPOUND! ALL UNITS CONVERGE!');
    this.navGrid.markDirty();
    this.emitHUD();
  }

  private findBruteBreakableTarget(z: ZombieEntity): ObstacleRuntime | null {
    return findBruteTargetHelper(z, this.obstacles);
  }

  private zombieAttackHuman(z: ZombieEntity, h: HumanEntity): void {
    if (!h.alive) return;
    if (z.zClass === 'crawler') {
      h.slowTimer = 3.0;
    }
    if (z.zClass === 'brute') {
      h.shieldBroken = true;
    }

    const strain = this.save.heroes?.[z.zClass]?.viralStrain ?? 'standard';
    let bonusStrainDmg = 0;
    if (strain === 'acid') {
      h.shieldBroken = true;
      bonusStrainDmg = 12;
    } else if (strain === 'cryo') {
      h.slowTimer = Math.max(h.slowTimer, 4.0);
    } else if (strain === 'emp') {
      for (const obs of this.obstacles) {
        if (obs.destroyed) continue;
        if (
          (obs.def.kind === 'lamp_pole' || obs.def.kind === 'alarm_post') &&
          Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z) <= 6.5
        ) {
          if (obs.def.kind === 'lamp_pole' && obs.powered) {
            obs.powered = false;
            obs.spotlightCone?.setVisible(false);
          } else if (obs.def.kind === 'alarm_post' && obs.alarmActive) {
            obs.alarmActive = false;
            obs.handle.setGeneratorActive?.(false);
          }
        }
      }
    }

    h.hp -= z.damage + bonusStrainDmg;
    sound.playBite();

    if (h.hp <= 0) {
      this.heroKills[z.zClass] = (this.heroKills[z.zClass] ?? 0) + 1;
      // Automatic in-raid feeding: heals hero +20% HP & grants 5s Frenzy!
      z.hp = Math.min(z.maxHp, z.hp + Math.round(z.maxHp * 0.2));
      z.frenzyTimer = 5.0;
      this.chargeHeroOverdrive(z.goCode === 'B' ? 'B' : 'A', 26);
      this.masteryDelta.packAlpha += 14;
      this.convertHumanByBite(h, h.injured);
      if (z.isFeralAlly) {
        this.triggerCombo('cage_chaos', 'CAGE CHAOS', '+30 XP • FERAL TAKEDOWN', 30, '#4ade80');
      } else if (this.blackoutActive || this.missionElapsedSec - this.lastBlackoutTime <= 10) {
        this.triggerCombo('blackout_ambush', 'BLACKOUT AMBUSH', '+30 XP • DARKNESS STRIKE', 30, '#38bdf8');
      }
    } else {
      h.rig.setHealthBar?.(h.hp / h.maxHp, true);
      this.alertHumanToCombat(h, z.pos);
      this.checkDaleEscapeTrigger(h);
    }
  }

  private applyZombieSeparation(z: ZombieEntity, dt: number): void {
    const { x: pushX, z: pushZ } = computeZombieSeparationVector(z, this.zombies);
    if (pushX !== 0 || pushZ !== 0) {
      z.pos.x += pushX * dt * 2.2;
      z.pos.z += pushZ * dt * 2.2;
      if (z.pos.y < 1.0) {
        this.resolveEntityObstacles(
          z.pos,
          z.zClass === 'brute' ? 0.56 : 0.4,
          z.zClass === 'crawler',
          false
        );
      }
      this.clampToMap(z.pos, 0.8);
    }
  }

  // =========================================================================
  // A* Path Following, Collision & Sightline Helpers
  // =========================================================================

  private followNavPath(
    agent: {
      pos: THREE.Vector3;
      facingYaw: number;
      path: Vec2[];
      pathIndex: number;
      pathTimer: number;
      lastPathGoal: Vec2 | null;
    },
    goal: THREE.Vector3,
    speed: number,
    dt: number,
    navType: 'human' | ZombieClass
  ): number {
    const goalMoved =
      !agent.lastPathGoal ||
      Math.hypot(goal.x - agent.lastPathGoal.x, goal.z - agent.lastPathGoal.z) > 2.0;

    if (agent.pathTimer <= 0 || agent.path.length === 0 || goalMoved) {
      agent.path = this.navGrid.findPath(
        { x: agent.pos.x, z: agent.pos.z },
        { x: goal.x, z: goal.z },
        navType
      );
      agent.pathIndex = 0;
      agent.pathTimer = 0.45 + Math.random() * 0.15;
      agent.lastPathGoal = { x: goal.x, z: goal.z };
    }

    while (agent.pathIndex < agent.path.length - 1) {
      const wp = agent.path[agent.pathIndex];
      if (Math.hypot(wp.x - agent.pos.x, wp.z - agent.pos.z) < 0.85) {
        agent.pathIndex++;
      } else {
        break;
      }
    }

    const activeWp = agent.path[agent.pathIndex] ?? { x: goal.x, z: goal.z };
    const wpVec = new THREE.Vector3(activeWp.x, agent.pos.y, activeWp.z);
    const isCrawler = navType === 'crawler';
    const movedSpeed = this.moveEntityDirect(agent.pos, wpVec, speed, dt, isCrawler, false);

    const dx = activeWp.x - agent.pos.x;
    const dz = activeWp.z - agent.pos.z;
    if (Math.hypot(dx, dz) > 0.08) {
      agent.facingYaw = angleLerp(agent.facingYaw, Math.atan2(dx, dz), Math.min(1, dt * 11));
    }
    return movedSpeed;
  }

  private moveEntityDirect(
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

    const stepDist = Math.min(dist, speed * dt);
    const prevX = pos.x;
    const prevZ = pos.z;
    pos.x += (dx / dist) * stepDist;
    pos.z += (dz / dist) * stepDist;

    if (pos.y < 1.0) {
      this.resolveEntityObstacles(pos, 0.4, isCrawler, isCrouchingAlpha);
    }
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
    const k = obs.def.kind;
    if (k === 'gate' && obs.isOpen) return false;
    if (k === 'ladder' || k === 'alarm_post' || k === 'lamp_pole' || k === 'oil_slick') return false;
    if (isCrawler && (k === 'vent' || k === 'fence_chainlink' || k === 'hedge')) {
      return false;
    }
    if (isCrouchingAlpha && k === 'hedge') {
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
    for (let pass = 0; pass < 2; pass++) {
      for (const obs of this.obstacles) {
        if (!this.isObstacleBlockingMovement(obs, isCrawler, isCrouchingAlpha)) continue;
        resolveCircleAABB(pos, radius, obs.aabb);
      }
    }
  }

  private clampToMap(pos: THREE.Vector3, margin: number): void {
    const halfW = this.level.mapWidth * 0.5 - margin;
    const halfD = this.level.mapDepth * 0.5 - margin;
    pos.x = THREE.MathUtils.clamp(pos.x, -halfW, halfW);
    pos.z = THREE.MathUtils.clamp(pos.z, -halfD, halfD);
  }

  private getContainingBuilding(pt: THREE.Vector3): BuildingRuntime | null {
    for (const b of this.buildings) {
      const halfW = b.def.w * 0.5 + 0.15;
      const halfD = b.def.d * 0.5 + 0.15;
      if (
        Math.abs(pt.x - b.def.x) <= halfW &&
        Math.abs(pt.z - b.def.z) <= halfD &&
        pt.y < b.def.wallHeight - 0.35
      ) {
        return b;
      }
    }
    return null;
  }

  private hasClearLOS(
    from: THREE.Vector3,
    to: THREE.Vector3,
    targetIsCrouching: boolean
  ): boolean {
    const fromY = from.y + 1.55;
    const toY = to.y + (targetIsCrouching ? 0.85 : 1.45);

    // 1. Bulletproof 3D Roof Slab Occlusion (prevents rooftop/watchtower guards seeing through ceilings!)
    for (const b of this.buildings) {
      const roofY = b.def.wallHeight;
      const halfW = b.def.w * 0.5 + 0.2;
      const halfD = b.def.d * 0.5 + 0.2;
      const fromInside =
        Math.abs(from.x - b.def.x) <= halfW &&
        Math.abs(from.z - b.def.z) <= halfD &&
        from.y < roofY - 0.35;
      const toInside =
        Math.abs(to.x - b.def.x) <= halfW &&
        Math.abs(to.z - b.def.z) <= halfD &&
        to.y < roofY - 0.35;
      const fromAbove = from.y >= roofY - 0.35;
      const toAbove = to.y >= roofY - 0.35;
      if ((fromInside && toAbove) || (toInside && fromAbove)) {
        return false;
      }
      if ((fromY >= roofY - 0.12 && toY < roofY - 0.12) || (toY >= roofY - 0.12 && fromY < roofY - 0.12)) {
        const dy = toY - fromY;
        if (Math.abs(dy) > 1e-4) {
          const t = (roofY - fromY) / dy;
          if (t > 0 && t < 1) {
            const ix = from.x + (to.x - from.x) * t;
            const iz = from.z + (to.z - from.z) * t;
            if (Math.abs(ix - b.def.x) <= halfW && Math.abs(iz - b.def.z) <= halfD) {
              return false;
            }
          }
        }
      }
    }

    // 2. Wall / Barrier / Prop Occlusion (never skip building walls when either side is indoors!)
    const observerIndoors = this.getContainingBuilding(from) !== null;
    const targetIndoors = this.getContainingBuilding(to) !== null;
    const elevatedView = !observerIndoors && !targetIndoors && (from.y > 2.2 || to.y > 2.2);

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const k = obs.def.kind;
      if (
        k === 'fence_chainlink' ||
        k === 'gate' ||
        k === 'vent' ||
        k === 'propane' ||
        k === 'generator' ||
        k === 'watchtower' ||
        k === 'supply_cache' ||
        k === 'campfire' ||
        k === 'alarm_post' ||
        k === 'ladder' ||
        k === 'lamp_pole'
      ) {
        continue;
      }
      if (elevatedView && obs.def.h < 2.4) continue;
      if ((k === 'hedge' || k === 'barrier' || k === 'desk' || k === 'locker') && !targetIsCrouching) {
        continue;
      }

      if (segmentIntersectsAABB3D(from.x, fromY, from.z, to.x, toY, to.z, obs.aabb, obs.def.h)) {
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
    // Ground guards cannot easily spot crouched Alpha Z on top of a roof unless far enough to have an angle
    if (pt.y > h.pos.y + 2.0 && targetIsCrouching) {
      const horiz = Math.hypot(pt.x - h.pos.x, pt.z - h.pos.z);
      if (horiz < 10.5) return false;
    }

    const dx = pt.x - h.pos.x;
    const dz = pt.z - h.pos.z;
    const dist = Math.hypot(dx, dz);
    // True Light-Level Stealth: deep shadow shrinks guard vision up to -58%, crouching cuts another -40%!
    const ptIllum = this.computePointIllumination(pt);
    const lightRangeMult = 0.42 + ptIllum * 0.68; // 0.51 in pitch dark -> 1.10 under floodlight
    const crouchMult = this.isProne && pt === this.alphaPos ? 0.42 : targetIsCrouching ? 0.6 : 1.0;
    const blackoutMult = computeBlackoutVisionMult(this.blackoutActive, Boolean(this.getContainingBuilding(pt)));
    const effectiveRange = h.visionRange * lightRangeMult * crouchMult * blackoutMult;
    if (dist > effectiveRange) return false;
    if (dist < 0.75 && Math.abs(pt.y - h.pos.y) < 1.6) {
      return this.hasClearLOS(h.pos, pt, targetIsCrouching);
    }

    const fwdX = Math.sin(h.facingYaw);
    const fwdZ = Math.cos(h.facingYaw);
    const dot = dist > 1e-4 ? (dx * fwdX + dz * fwdZ) / dist : 1;
    if (dot < Math.cos(h.visionHalfAngleRad)) return false;

    return this.hasClearLOS(h.pos, pt, targetIsCrouching);
  }

  private computeTouchAimAssist(
    dt: number,
    isMoving: boolean
  ): { frictionScale: number; dYaw: number; dPitch: number; active: boolean } {
    const camPos = this.cameraRig.camera.position;
    const camDir = new THREE.Vector3();
    this.cameraRig.getForwardVector(camDir);
    const range = this.equippedWeapon === 'shotgun' ? 16 : 30;
    const frictionRad = THREE.MathUtils.degToRad(2.8);
    const magnetRad = THREE.MathUtils.degToRad(4.5);

    let bestAng = Infinity;
    let bestDir: THREE.Vector3 | null = null;
    for (const h of this.humans) {
      if (!h.alive) continue;
      const dx = h.pos.x - camPos.x;
      const dy = h.pos.y + 1.25 - camPos.y;
      const dz = h.pos.z - camPos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.3 || d > range) continue;
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      const ang = Math.acos(THREE.MathUtils.clamp(nx * camDir.x + ny * camDir.y + nz * camDir.z, -1, 1));
      if (ang < magnetRad && ang < bestAng && this.hasClearLOS(this.alphaPos, h.pos, false)) {
        bestAng = ang;
        bestDir = new THREE.Vector3(nx, ny, nz);
      }
    }
    if (!bestDir) return { frictionScale: 1, dYaw: 0, dPitch: 0, active: false };

    const frictionScale = bestAng <= frictionRad ? 0.55 : 1.0;
    let dYaw = 0;
    let dPitch = 0;
    if (isMoving) {
      const curYaw = this.cameraRig.getForwardYaw();
      const curPitch = this.cameraRig.getPitch();
      const tYaw = Math.atan2(bestDir.x, -bestDir.z);
      const tPitch = Math.asin(THREE.MathUtils.clamp(bestDir.y, -1, 1));
      let diffYaw = tYaw - curYaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      const diffPitch = tPitch - curPitch;
      const len = Math.hypot(diffYaw * Math.cos(curPitch), diffPitch) || 1e-6;
      const maxStep = Math.min(THREE.MathUtils.degToRad(10) * dt, THREE.MathUtils.degToRad(0.5), bestAng);
      const k = Math.min(1, maxStep / len);
      dYaw = diffYaw * k;
      dPitch = diffPitch * k;
    }
    return { frictionScale, dYaw, dPitch, active: true };
  }

  private findVisibleZombieForHuman(h: HumanEntity): ZombieEntity | null {
    for (const z of this.zombies) {
      if (!z.alive || !z.active) continue;
      const isCrawler = z.zClass === 'crawler';
      const isTwitch = z.zClass === 'skittish';
      const lowProfile = isCrawler || isTwitch;
      if (lowProfile) {
        const d = h.pos.distanceTo(z.pos);
        const inVentLight = this.ventFloodlights.some(
          (vf) => vf.active && Math.hypot(z.pos.x - vf.target.x, z.pos.z - vf.target.z) < 3.4
        );
        const stealthLimit = isCrawler ? 4.2 : 5.4;
        if (d > stealthLimit && !inVentLight) continue;
      }
      if (this.canHumanSeePoint(h, z.pos, lowProfile)) {
        return z;
      }
    }
    return null;
  }

  // =========================================================================
  // Target Finders (Far Cry 3 Bite Lock, Unified Interact, Shoot Assist)
  // =========================================================================

  private findNearestLivingHuman(from: THREE.Vector3, groundOnly: boolean, maxDist = Infinity): HumanEntity | null {
    return findLivingHumanHelper(this.humans, from.x, from.z, groundOnly, maxDist);
  }

  private findBiteTarget(): { human: HumanEntity; isStealth: boolean; label: string } | null {
    let best: { human: HumanEntity; isStealth: boolean; label: string } | null = null;
    let bestScore = Infinity;

    for (const h of this.humans) {
      if (!h.alive) continue;

      const horizDist = Math.hypot(h.pos.x - this.alphaPos.x, h.pos.z - this.alphaPos.z);
      const yDiff = Math.abs(h.pos.y - this.alphaPos.y);
      const isDropFromAbove = this.alphaPos.y > h.pos.y + 1.0 && horizDist < 3.4;

      if (yDiff >= 1.5 && !isDropFromAbove) continue;

      const isUnawareOrCiv =
        h.def.archetype === 'civilian' || h.injured || h.state !== 'combat';
      // Check flank angle if in combat
      let flanked = false;
      if (h.state === 'combat' && horizDist > 0.1) {
        const toAlphaX = (this.alphaPos.x - h.pos.x) / horizDist;
        const toAlphaZ = (this.alphaPos.z - h.pos.z) / horizDist;
        const hFwdX = Math.sin(h.facingYaw);
        const hFwdZ = Math.cos(h.facingYaw);
        flanked = toAlphaX * hFwdX + toAlphaZ * hFwdZ < -0.15;
      }

      const isStealth = isUnawareOrCiv || flanked || isDropFromAbove;
      const maxRange = isStealth ? 3.8 : 3.3;
      if (horizDist > maxRange) continue;
      if (!this.hasClearLOS(this.alphaPos, h.pos, true)) continue;

      const score = horizDist - (isStealth ? 0.6 : 0);
      if (score < bestScore) {
        bestScore = score;
        const label = h.injured
          ? 'TURN CRAWLER'
          : isDropFromAbove
            ? 'DROP BITE'
            : h.def.archetype === 'civilian'
              ? 'TURN CIVILIAN'
              : isStealth
                ? 'AMBUSH'
                : 'BITE';
        best = { human: h, isStealth, label };
      }
    }

    return best;
  }

  private findInteractTarget(): {
    obstacle: ObstacleRuntime | null;
    kind: Exclude<InteractKind, null>;
    label: string;
  } | null {
    // 0. Co-Op Revive Partner (highest priority when partner is downed nearby!)
    if (this.coopActive && this.partnerConnected && this.partnerDowned && !this.localDowned) {
      const dp = Math.hypot(
        this.partnerPos.x - this.alphaPos.x,
        this.partnerPos.z - this.alphaPos.z
      );
      if (dp <= 2.9 && Math.abs(this.partnerPos.y - this.alphaPos.y) < 1.8) {
        return {
          obstacle: null,
          kind: 'revive_partner',
          label: `REVIVE ${this.partnerCallsign}`,
        };
      }
    }

    const elevated = this.alphaPos.y >= 1.0;

    // 1. Highest priority: Ladders (climb up from ground, climb down from roof/watchtower!)
    for (const obs of this.obstacles) {
      if (obs.def.kind !== 'ladder') continue;
      if (!elevated) {
        const dBase = Math.hypot(obs.def.x - this.alphaPos.x, obs.def.z - this.alphaPos.z);
        if (dBase < 2.3) {
          return { obstacle: obs, kind: 'ladder', label: 'CLIMB UP' };
        }
      } else {
        const topX = obs.def.climbTopPos?.x ?? obs.def.x;
        const topZ = obs.def.climbTopPos?.z ?? obs.def.z;
        const dTop = Math.hypot(topX - this.alphaPos.x, topZ - this.alphaPos.z);
        if (dTop < 2.6) {
          return { obstacle: obs, kind: 'ladder', label: 'CLIMB DOWN' };
        }
      }
    }

    if (elevated) return null;

    let best: {
      obstacle: ObstacleRuntime;
      kind: Exclude<InteractKind, null>;
      label: string;
      priority: number;
      dist: number;
    } | null = null;

    const offer = (
      obstacle: ObstacleRuntime,
      kind: Exclude<InteractKind, null>,
      label: string,
      priority: number,
      dist: number
    ) => {
      if (!best || priority < best.priority || (priority === best.priority && dist < best.dist)) {
        best = { obstacle, kind, label, priority, dist };
      }
    };

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const d = Math.hypot(obs.def.x - this.alphaPos.x, obs.def.z - this.alphaPos.z);
      const reach = Math.max(obs.def.w, obs.def.d) * 0.5 + 1.85;

      if (obs.def.kind === 'armory' && d < 2.75) {
        offer(obs, 'armory', 'LOOT ARMORY', 1, d);
      } else if (obs.def.kind === 'intel_log' && !obs.destroyed && d < 2.65) {
        offer(obs, 'intel_log', 'READ INTEL', 2, d);
      } else if (obs.def.kind === 'supply_cache' && d < 2.65) {
        offer(obs, 'cache', 'LOOT CACHE', 2, d);
      } else if (obs.def.kind === 'alarm_post' && obs.alarmActive && d < 2.6) {
        offer(obs, 'alarm', 'CUT ALARM', 3, d);
      } else if (obs.def.kind === 'generator' && obs.generatorActive && d < 2.95) {
        offer(obs, 'generator', 'CUT POWER', 4, d);
      } else if (obs.def.kind === 'feral_cage' && !obs.cageOpened && d < Math.max(3.1, reach)) {
        offer(obs, 'feral_cage', 'UNLOCK CAGE', 4, d);
      } else if (obs.def.kind === 'gate' && !obs.isOpen && d < Math.max(3.0, reach)) {
        offer(obs, 'gate', 'OPEN GATE', 5, d);
      } else if (
        this.c4Unlocked &&
        this.c4Available > 0 &&
        (obs.def.kind === 'wall_wood_weak' || obs.def.kind === 'crate') &&
        d < Math.max(2.8, reach)
      ) {
        offer(obs, 'plant_c4', 'PLANT C4', 6, d);
      } else if (obs.def.kind === 'propane' && obs.fuseTimer <= 0 && d < 2.75) {
        if (this.c4Unlocked && this.c4Available > 0) {
          offer(obs, 'plant_c4', 'PLANT C4', 7, d);
        } else {
          offer(obs, 'propane', 'CRACK TANK', 7, d);
        }
      }
    }

    const picked = best as {
      obstacle: ObstacleRuntime;
      kind: Exclude<InteractKind, null>;
      label: string;
    } | null;
    if (picked) {
      return { obstacle: picked.obstacle, kind: picked.kind, label: picked.label };
    }

    // Companion Team-Up when standing right beside an active hero!
    const nearHero = this.zombies.find(
      (z) => z.alive && z.active && !z.isFeralAlly && z.pos.distanceTo(this.alphaPos) <= 4.5
    );
    if (nearHero) {
      return { obstacle: null, kind: 'team_up', label: `${nearHero.callsign} TEAM-UP` };
    }
    return null;
  }

  private shootOutLampPole(obs: ObstacleRuntime): void {
    if (!obs.powered) return;
    obs.powered = false;
    obs.handle.setGeneratorActive?.(false);
    sound.playGlassShatter();
    this.effects.spawnLureRipple(new THREE.Vector3(obs.def.x, 0.25, obs.def.z));
    this.effects.spawnBiteBurst(new THREE.Vector3(obs.def.x, 5.2, obs.def.z), false);
    this.squadBoard.reportDarkenedLight(new THREE.Vector3(obs.def.x, 0, obs.def.z));
    this.pushCallout('YARD LAMP SHOT OUT!', 'cyan', 1.8);
  }

  private computePointIllumination(pt: THREE.Vector3): number {
    // Base moonlit night shadow (0.14 indoors, 0.20 outdoors)
    let illum = this.getContainingBuilding(pt) ? 0.14 : 0.2;

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      if (obs.def.kind === 'lamp_pole' && obs.powered) {
        const d = Math.hypot(pt.x - obs.def.x, pt.z - obs.def.z);
        if (d < 13.5) {
          illum = Math.max(illum, THREE.MathUtils.clamp(1.0 - d / 13.5, 0, 1) * 0.95);
        }
      } else if (obs.def.kind === 'campfire') {
        const d = Math.hypot(pt.x - obs.def.x, pt.z - obs.def.z);
        if (d < 8.5) {
          illum = Math.max(illum, THREE.MathUtils.clamp(1.0 - d / 8.5, 0, 1) * 0.85);
        }
      } else if (obs.def.kind === 'watchtower' && obs.powered) {
        const bx = obs.def.x + Math.sin(obs.sweepAngle) * 8.2;
        const bz = obs.def.z + Math.cos(obs.sweepAngle) * 8.2;
        const d = Math.hypot(pt.x - bx, pt.z - bz);
        if (d < 4.5 && !this.getContainingBuilding(pt)) {
          illum = Math.max(illum, THREE.MathUtils.clamp(1.0 - d / 4.5, 0, 1));
        }
      }
    }

    for (const vf of this.ventFloodlights) {
      if (!vf.active) continue;
      const d = Math.hypot(pt.x - vf.target.x, pt.z - vf.target.z);
      if (d < 5.2) {
        illum = Math.max(illum, THREE.MathUtils.clamp(1.0 - d / 5.2, 0, 1) * 0.9);
      }
    }

    return THREE.MathUtils.clamp(illum, 0, 1);
  }

  private updateSniperLaser(h: HumanEntity, length: number): void {
    if (length <= 0.1) {
      this.hideSniperLaser(h.id);
      return;
    }
    let line = this.sniperLasers.get(h.id);
    if (!line) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.55,
      });
      line = new THREE.Line(geo, mat);
      this.entityGroup.add(line);
      this.sniperLasers.set(h.id, line);
    }
    line.visible = true;
    const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const sx = h.pos.x;
    const sy = h.pos.y + 1.35;
    const sz = h.pos.z;
    const ex = sx + Math.sin(h.facingYaw) * length;
    const ey = h.inWatchtowerId || h.rooftopBuildingId ? 1.0 : sy;
    const ez = sz + Math.cos(h.facingYaw) * length;
    posAttr.setXYZ(0, sx, sy, sz);
    posAttr.setXYZ(1, ex, ey, ez);
    posAttr.needsUpdate = true;
  }

  private hideSniperLaser(id: string): void {
    const line = this.sniperLasers.get(id);
    if (line) line.visible = false;
  }

  private countInfectedDowned(): number {
    let n = 0;
    for (const h of this.humans) {
      if (!h.alive && h.infectedDowned && h.hp > 0) n++;
    }
    return n;
  }

  private countRemainingLoot(): number {
    let n = 0;
    for (const obs of this.obstacles) {
      if (!obs.destroyed && (obs.def.kind === 'armory' || obs.def.kind === 'supply_cache')) n++;
    }
    return n;
  }

  // =========================================================================
  // Preview Ghosts, Dynamic Spotlights, Campfires & Bark Helpers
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
      const t = THREE.MathUtils.clamp(
        (elapsed - g.startSec) / Math.max(0.1, g.endSec - g.startSec),
        0,
        1
      );
      g.curve.getPoint(t, g.mesh.position);

      if (t >= 0.99 && !g.reached) {
        g.reached = true;
        if (g.zombieClass === 'brute') {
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

    for (const h of this.humans) {
      if (!h.alive || h.injured || h.inWatchtowerId || h.def.archetype === 'civilian') continue;
      const tx = h.pos.x + Math.sin(h.facingYaw) * 6.5;
      const tz = h.pos.z + Math.cos(h.facingYaw) * 6.5;
      this.spotlightScratch.push({
        pos: new THREE.Vector3(h.pos.x, h.pos.y + 1.35, h.pos.z),
        target: new THREE.Vector3(tx, h.pos.y, tz),
        color: h.state === 'combat' ? 0xf87171 : 0xfde047,
        intensity: 14,
        angle: Math.min(0.65, h.visionHalfAngleRad),
        distance: Math.min(16, h.visionRange + 2),
      });
    }

    this.lighting.updateSpotlightPool(this.spotlightScratch, focusPos);
  }

  private updateCampfireLights(focusPos: THREE.Vector3): void {
    this.campfireScratch.length = 0;
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      if (obs.def.kind === 'campfire') {
        this.campfireScratch.push({
          pos: new THREE.Vector3(obs.def.x, 0.72, obs.def.z),
          intensity: 9.0,
          distance: 14.0,
          color: 0xff7b24,
          flicker: true,
        });
      } else if (obs.def.kind === 'lamp_pole' && obs.powered) {
        this.campfireScratch.push({
          pos: new THREE.Vector3(obs.def.x, 6.2, obs.def.z),
          intensity: 11.5,
          distance: 21.0,
          color: 0xffa63d,
          flicker: false,
        });
      }
    }
    this.lighting.updateCampfirePool(this.campfireScratch, focusPos);
  }

  private triggerBark(
    speaker: string,
    text: string,
    tone: ActiveBark['tone'],
    durationSec = 3.2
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
  // HUD Snapshot, Mission 1 Tutorial Hints & Result Payload
  // =========================================================================

  private countHumansRemaining(): number {
    let n = 0;
    for (const h of this.humans) {
      if (h.alive) n++;
    }
    return n;
  }

  private countCiviliansRemaining(): number {
    let n = 0;
    for (const h of this.humans) {
      if (h.alive && h.def.archetype === 'civilian') n++;
    }
    return n;
  }

  private countActiveAlarms(): number {
    let n = 0;
    for (const obs of this.obstacles) {
      if (obs.def.kind === 'alarm_post' && obs.alarmActive && !obs.destroyed) n++;
    }
    return n;
  }

  private computeTutorialHint(alarmsRemaining: number, _humansRemaining: number): string | null {
    return computeTutorialHintHelper({
      phase: this.phase,
      level: this.level,
      biteUnlocked: this.biteUnlocked,
      lureUnlocked: this.lureUnlocked,
      infectedDownedCount: this.countInfectedDowned(),
      humansBitten: this.humansBitten,
      alarmsRemaining,
      alarmTriggered: this.alarmTriggered,
      hasLootedArmoryOnce: this.hasLootedArmoryOnce,
      lootRemaining: this.countRemainingLoot(),
    });
  }

  private computeSurvivingOriginalSquad(): HordeCounts {
    if (this.zombies.length === 0 && this.totalDeployedAtStart > 0) {
      return cloneHorde(this.deployedSquad);
    }

    const counts = zeroHorde();
    for (const z of this.zombies) {
      if (z.alive && !z.convertedInRaid) {
        counts[z.zClass] += 1;
      }
    }
    return counts;
  }

  private computeHordeAliveHUD(): HordeCounts {
    if (this.phase === 'blueprint') {
      return cloneHorde(this.deployedSquad);
    }
    const counts = zeroHorde();
    for (const z of this.zombies) {
      if (z.alive) counts[z.zClass] += 1;
    }
    if (this.phase === 'scout' && totalHorde(counts) === 0) {
      return cloneHorde(this.deployedSquad);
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
      civiliansTurned: this.civiliansTurned,
      humansShot: this.humansShot,
      crawlersCreatedFromBlast: this.crawlersCreatedFromBlast,
      bonusSuppliesLooted: this.bonusSuppliesLooted,
      spottedDuringScout: this.spottedDuringScout,
      alarmTriggered: this.alarmTriggered,
      nemesisBitten: this.nemesisBitten,
      nemesisEscaped: this.nemesisEscaped,
      heroKills: { ...this.heroKills },
      bonusComboXp: this.bonusComboXp,
      capturedTrait: this.capturedTrait,
      discoveredLogId: this.discoveredLogId,
      baseJobSupplies: this.baseJobBonuses.bonusSupplies,
      baseJobMutagen: this.baseJobBonuses.bonusMutagen,
      masteryDelta: { ...this.masteryDelta },
    };
  }

  private buildDeployedHeroHUD(): DeployedHeroHUD[] {
    return buildDeployedHeroHelper(this.zombies, this.deployedSquad, this.save);
  }

  private buildWorldHeroTrackers(): WorldHeroTrackerHUD[] {
    return buildTrackersHelper(this.phase, this.zombies, this.alphaPos, this.cameraRig.camera);
  }

  private buildBlueprintHeroPins(): BlueprintHeroPinHUD[] {
    return buildBlueprintPinsHelper(this.phase, this.orders, this.save, (pt) => this.cameraRig.worldToScreen(pt));
  }

  public getHUDState(): MissionHUDState {
    const hordeAlive = this.computeHordeAliveHUD();
    const deployedClasses = ZOMBIE_CLASS_ORDER.filter((c) => this.deployedSquad[c] > 0);
    const goAHero = this.zombies.find((z) => z.alive && !z.convertedInRaid && z.goCode === 'A');
    const goBHero = this.zombies.find((z) => z.alive && !z.convertedInRaid && z.goCode === 'B');
    const orderAClass = this.orders.find((o) => o.goCode === 'A')?.zombieClass ?? null;
    const orderBClass = this.orders.find((o) => o.goCode === 'B')?.zombieClass ?? null;
    const resolvedClassA: ZombieClass | null = goAHero?.zClass ?? orderAClass ?? deployedClasses[0] ?? null;
    const resolvedClassB: ZombieClass | null = goBHero?.zClass ?? orderBClass ?? deployedClasses[1] ?? null;
    const goACount = this.zombies.filter((z) => z.alive && !z.active && z.goCode === 'A').length;
    const goBCount = this.zombies.filter((z) => z.alive && !z.active && z.goCode === 'B').length;

    const biteLock =
      (this.phase === 'scout' || this.phase === 'raid') && !this.localDowned
        ? this.findBiteTarget()
        : null;
    const interactLock =
      (this.phase === 'scout' || this.phase === 'raid' || this.phase === 'captured') &&
      !this.localDowned
        ? this.findInteractTarget()
        : null;

    const ammo =
      this.equippedWeapon === 'none' ? 0 : this.ammoByWeapon[this.equippedWeapon];
    const maxAmmo =
      this.equippedWeapon === 'none' ? 0 : this.maxAmmoByWeapon[this.equippedWeapon];

    const alarmsRemaining = this.countActiveAlarms();
    const humansRemaining = this.countHumansRemaining();

    const coopInfo: CoopHUDInfo | null = this.coopActive
      ? {
          active: true,
          isHost: this.coopIsHost,
          roomCode: this.coopHudOverride?.roomCode ?? '',
          partnerConnected: this.partnerConnected,
          partnerCallsign: this.partnerCallsign,
          partnerHp: Math.ceil(this.partnerHp),
          partnerMaxHp: this.partnerMaxHp,
          partnerDowned: this.partnerDowned,
          partnerDownedTimer: Math.ceil(this.partnerDownedTimer),
          localDowned: this.localDowned,
          localDownedTimer: Math.ceil(this.localDownedTimer),
          voiceMode: this.coopHudOverride?.voiceMode ?? 'ptt',
          voiceConnected: this.coopHudOverride?.voiceConnected ?? false,
          voiceError: this.coopHudOverride?.voiceError ?? null,
          pingMs: this.coopHudOverride?.pingMs ?? 0,
          localSpeaking: this.coopHudOverride?.localSpeaking ?? false,
          partnerSpeaking: this.coopHudOverride?.partnerSpeaking ?? false,
          pttActive: this.coopHudOverride?.pttActive ?? false,
        }
      : null;

    return {
      phase: this.phase,
      levelId: this.level.id,
      levelName: this.level.name,
      isTutorialMission: this.level.id === 'r1_s1_oakridge',
      tutorialHint: this.computeTutorialHint(alarmsRemaining, humansRemaining),
      alphaHp: Math.ceil(this.alphaHp),
      alphaMaxHp: this.alphaMaxHp,
      suspicion: this.globalSuspicion,
      baseAlerted: this.baseAlerted,
      alarmTriggered: this.alarmTriggered,
      alarmsRemaining,
      isCrouching: this.isCrouching,
      isSprinting: this.isSprinting,
      isDiving: this.diveTimer > 0,
      elevationY: this.alphaPos.y,
      inShadow: this.alphaIllumination < 0.34,
      illumination: this.alphaIllumination,
      insideBuildingLabel: this.insideBuildingLabel,
      humansRemaining,
      humansTotal: this.humansTotal,
      civiliansRemaining: this.countCiviliansRemaining(),
      hordeAlive,
      totalHordeAlive: totalHorde(hordeAlive),
      stagedUnassigned: cloneHorde(this.stagedUnassigned),
      orders: this.orders.map((o) => ({
        ...o,
        dropPos: { ...o.dropPos },
        targetPos: { ...o.targetPos },
      })),
      scannedPins: this.buildScannedIntelPins(),
      blueprintHeroPins: this.buildBlueprintHeroPins(),
      goACount,
      goBCount,
      goAFired: this.goAFired,
      goBFired: this.goBFired,
      goAHeroClass: resolvedClassA,
      goBHeroClass: resolvedClassB,
      craneWatchingSlot: this.craneWatchingSlot,
      pauseRouteSlot: this.pauseRouteSlot,
      canBite: Boolean(biteLock),
      biteIsStealth: biteLock ? biteLock.isStealth : false,
      biteTargetLabel: biteLock ? biteLock.label : 'BITE',
      canInteract: Boolean(interactLock),
      interactKind: interactLock ? interactLock.kind : null,
      interactLabel: interactLock ? interactLock.label : '',
      c4Available: this.c4Available,
      c4PlantedCount: this.plantedC4.length,
      equippedWeapon: this.equippedWeapon,
      unlockedWeapons: [...this.unlockedWeapons],
      ammo,
      maxAmmo,
      activeBark: this.activeBark ? { ...this.activeBark } : null,
      scoutedPercent: this.fogOfWar.getScoutedPercent(),
      activeCounters: [...this.activeCounters],
      slowMoActive: this.phase === 'tactical_pause',
      goCinematicLabel: this.goCinematicLabel,
      blueprintUnlocked:
        (this.save.unlockedFeatures.blueprintDrops || this.totalDeployedAtStart > 0) &&
        this.phase !== 'captured',
      isAiming: this.isAiming,
      aimLocked: this.aimLocked,
      aimHeadLocked: this.aimHeadLocked,
      aimLockProgress: Math.min(1, this.aimLockTimer / Math.max(0.05, this.aimLockThreshold)),
      isJumping:
        this.alphaPos.y > this.getWalkableSurfaceY(this.alphaPos.x, this.alphaPos.z) + 0.16,
      infectedDownedCount: this.countInfectedDowned(),
      outpostCaptured: this.outpostCaptured,
      lootRemaining: this.countRemainingLoot(),
      risenRecruitsCount: this.risenRecruitsCount,
      hitAngle: this.lastHitAngle,
      hitMarkerActive: this.hitMarkerTimer > 0,
      hitMarkerHeadshot: this.hitMarkerHeadshot,
      awarenessAngle: this.awarenessAngle,
      awarenessLevel: this.awarenessLevel,
      callout: this.activeCallout ? { ...this.activeCallout } : null,
      radarData:
        this.radarUnlocked && this.cameraRig.isFirstPersonActive(this.phase)
          ? this.buildRadarSnapshot()
          : null,
      isFirstPerson: this.cameraRig.isFirstPersonActive(this.phase),
      pointerLocked: typeof document !== 'undefined' && Boolean(document.pointerLockElement),
      aimAssistActive: this.aimAssistActive,
      biteUnlocked: this.biteUnlocked,
      lureUnlocked: this.lureUnlocked,
      scanUnlocked: this.scanUnlocked,
      radarUnlocked: this.radarUnlocked,
      c4Unlocked: this.c4Unlocked,
      objectiveMode: this.level.objectiveMode ?? 'capture',
      escapeDistanceM: this.level.escapeZone
        ? Math.max(
            0,
            Math.hypot(
              this.alphaPos.x - this.level.escapeZone.x,
              this.alphaPos.z - this.level.escapeZone.z
            )
          )
        : undefined,
      bioFeedEarned: this.bioFeedEarned,
      deployedHeroes: this.buildDeployedHeroHUD(),
      heroTrackers: this.buildWorldHeroTrackers(),
      coop: coopInfo,
      isProne: this.isProne,
      isLensActive: this.isLensActive,
      aimOrderSlot: this.aimOrderSlot,
      aimOrderLabel: this.aimOrderLabel,
      ...(() => {
        const act = this.computeActContext(biteLock, interactLock);
        const objText =
          this.phase === 'captured'
            ? 'OUTPOST CAPTURED • EXTRACT'
            : this.level.objectiveMode === 'escape'
              ? 'ESCAPE BLOCK B NORTH FENCE'
              : alarmsRemaining > 0
                ? `DISABLE ${alarmsRemaining} ALARM${alarmsRemaining > 1 ? 'S' : ''} • ${humansRemaining} HOSTILES`
                : `ELIMINATE ${humansRemaining} HOSTILES`;
        return {
          actLabel: act.label,
          actKind: act.kind,
          objectiveText: objText,
        };
      })(),
      activeComboBanner: this.activeComboBanner ? { ...this.activeComboBanner } : null,
      blackoutActive: this.blackoutActive,
      reflexGauge: Math.round(this.alphaReflex.gauge),
      reflexActive: this.alphaReflex.active,
      reflexWeakpoints: this.alphaReflex.active
        ? this.alphaReflex
            .collectWeakpoints(
              this.humans.map((h) => ({
                id: h.id,
                alive: h.alive,
                archetype: h.def.archetype,
                shieldBroken: h.shieldBroken,
                pos: h.pos,
                hasClearLOS: this.hasClearLOS(this.alphaPos, h.pos, false),
              })),
              this.obstacles.map((o) => ({
                id: o.def.id,
                kind: o.def.kind,
                destroyed: o.destroyed,
                cageOpened: o.cageOpened,
                pos: { x: o.def.x, y: 0, z: o.def.z },
                hasClearLOS: this.hasClearLOS(
                  this.alphaPos,
                  new THREE.Vector3(o.def.x, 1.0, o.def.z),
                  false
                ),
              })),
              (x, y, z) => {
                const p = this.cameraRig.worldToScreen(new THREE.Vector3(x, y, z));
                return { x: p.x, y: p.y, inFront: p.visible };
              }
            )
            .map((wp) => ({
              id: wp.id,
              label: wp.label,
              screenX: wp.screenX,
              screenY: wp.screenY,
              kind:
                wp.kind === 'RADIO PACK'
                  ? ('radio' as const)
                  : wp.kind === 'FUEL TANK'
                    ? ('tank' as const)
                    : wp.kind === 'KNEECAP'
                      ? ('kneecap' as const)
                      : wp.kind === 'PADLOCK'
                        ? ('padlock' as const)
                        : ('head' as const),
            }))
        : [],
      bossTitleCard: this.bossTitleCard ? { ...this.bossTitleCard } : null,
      comicBurst: this.comicBurst ? { ...this.comicBurst } : null,
      overdriveChargeA: this.overdriveChargeA / 100,
      overdriveChargeB: this.overdriveChargeB / 100,
      overdriveReadyA: this.overdriveChargeA >= 100,
      overdriveReadyB: this.overdriveChargeB >= 100,
      chainTakedownTimer: this.chainTakedownTimer,
      teamUpAvailable: (() => {
        const near = this.zombies.find(
          (z) => z.alive && z.active && !z.isFeralAlly && z.pos.distanceTo(this.alphaPos) <= 4.5
        );
        if (!near) return null;
        return {
          slot: near.goCode === 'B' ? ('B' as const) : ('A' as const),
          label: `${near.callsign} TEAM-UP`,
        };
      })(),
      weatherId: this.activeWeather,
      activeObjectiveLabel: (() => {
        switch (this.level.objectiveType) {
          case 'grid_sabotage':
            return 'SABOTAGE GRID';
          case 'assassinate':
            return 'ASSASSINATE TARGET';
          case 'convoy_ambush':
            return 'AMBUSH CONVOY';
          case 'heist':
            return 'HEIST & LOOT';
          case 'final_siege':
            return 'FINAL SIEGE';
          case 'escape':
            return 'ESCAPE BLOCK B';
          default:
            return this.level.objectiveMode === 'escape' ? 'ESCAPE BLOCK B' : 'CLEAR COMPOUND';
        }
      })(),
      intelLogFound: this.discoveredLogId ?? null,
    };
  }

  private buildRadarSnapshot(): RadarSnapshot {
    return buildRadarHelper({
      alphaPos: this.alphaPos,
      playerYaw: this.cameraRig.getForwardYaw(),
      humans: this.humans,
      zombies: this.zombies,
      obstacles: this.obstacles,
      buildings: this.buildings,
      outpostCaptured: this.outpostCaptured,
      commandBeaconPos: this.commandBeaconPos,
      commandBeaconTimer: this.commandBeaconTimer,
      coopActive: this.coopActive,
      partnerConnected: this.partnerConnected,
      partnerPos: this.partnerPos,
      partnerYaw: this.partnerYaw,
      partnerDowned: this.partnerDowned,
      coopPingPos: this.coopPingPos,
      coopPingTimer: this.coopPingTimer,
    });
  }

  // =========================================================================
  // 2P Co-Op Runtime (Partner Operative Rig, 3D Pings, Revive & State Sync)
  // =========================================================================

  public enableCoop(isHost: boolean, partnerCallsign = 'RECON-2'): void {
    this.coopActive = true;
    this.coopIsHost = isHost;
    this.partnerCallsign = partnerCallsign;
    this.partnerConnected = true;
    this.partnerPos.set(this.level.playerSpawn.x + 1.8, 0, this.level.playerSpawn.z);
    this.ensureCoopVisuals();
    this.emitHUD();
  }

  private ensureCoopVisuals(): void {
    if (!this.partnerRig || !this.partnerRig.group.parent) {
      this.partnerRig = createCoopPartnerMesh();
      this.partnerRig.group.position.copy(this.partnerPos);
      this.entityGroup.add(this.partnerRig.group);
    }
    if (!this.partnerRingMesh || !this.partnerRingMesh.parent) {
      const geo = new THREE.RingGeometry(0.55, 0.78, 24);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.partnerRingMesh = new THREE.Mesh(geo, mat);
      this.partnerRingMesh.rotation.x = -Math.PI / 2;
      this.partnerRingMesh.position.set(this.partnerPos.x, 0.08, this.partnerPos.z);
      this.entityGroup.add(this.partnerRingMesh);
    }
    if (!this.coopPingMesh || !this.coopPingMesh.parent) {
      const geo = new THREE.CylinderGeometry(0.14, 0.28, 3.6, 10);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.coopPingMesh = new THREE.Mesh(geo, mat);
      this.coopPingMesh.visible = false;
      this.entityGroup.add(this.coopPingMesh);
    }
  }

  public setCoopHUDInfo(info: CoopHUDInfo | null): void {
    this.coopHudOverride = info;
    if (info?.active) {
      this.coopActive = true;
      this.coopIsHost = info.isHost;
      this.partnerConnected = info.partnerConnected;
      this.partnerCallsign = info.partnerCallsign || 'RECON-2';
      this.ensureCoopVisuals();
    }
  }

  public updatePartnerState(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    downed: boolean;
    downedTimer: number;
    crouching: boolean;
    sprinting: boolean;
    connected: boolean;
    callsign?: string;
  }): void {
    if (!this.coopActive) this.enableCoop(this.coopIsHost, state.callsign ?? 'RECON-2');
    this.ensureCoopVisuals();
    this.partnerPos.set(state.x, state.y, state.z);
    this.partnerYaw = state.yaw;
    this.partnerHp = state.hp;
    this.partnerMaxHp = state.maxHp || 100;
    this.partnerDowned = state.downed;
    this.partnerDownedTimer = state.downedTimer;
    this.partnerCrouching = state.crouching;
    void state.sprinting;
    this.partnerConnected = state.connected;
    if (state.callsign) this.partnerCallsign = state.callsign;
  }

  public applyPartnerReviveLocal(): void {
    if (!this.localDowned) return;
    this.localDowned = false;
    this.localDownedTimer = 0;
    this.alphaHp = Math.max(60, Math.round(this.alphaMaxHp * 0.65));
    sound.playScan();
    this.pushCallout(`${this.partnerCallsign} REVIVED YOU!`, 'cyan', 2.6);
    this.emitHUD();
  }

  public triggerLocalPing(kind: CoopPingKind): void {
    if (!this.coopActive) return;
    const ping = this.findCrosshairPingTarget();
    const pos = ping ? ping.pos : this.alphaPos.clone();
    this.spawnCoopPing(kind, pos.x, pos.y, pos.z, 'YOU');
    this.callbacks.onCoopPing?.(kind, pos.x, pos.y, pos.z);
  }

  public spawnCoopPing(
    kind: CoopPingKind,
    x: number,
    y: number,
    z: number,
    sender = 'PARTNER'
  ): void {
    this.ensureCoopVisuals();
    const colorMap: Record<CoopPingKind, number> = {
      spot: 0xfacc15,
      breach: 0xf97316,
      sync_go: 0x4ade80,
      help: 0xef4444,
    };
    const labelMap: Record<CoopPingKind, string> = {
      spot: 'SPOT TARGET',
      breach: 'BREACH HERE',
      sync_go: 'SYNC GO!',
      help: 'NEED REVIVE!',
    };
    const hex = colorMap[kind] ?? 0xfacc15;
    this.coopPingPos = new THREE.Vector3(x, y, z);
    this.coopPingTimer = 6.0;
    if (this.coopPingMesh) {
      this.coopPingMesh.visible = true;
      this.coopPingMesh.position.set(x, y + 1.8, z);
      (this.coopPingMesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
    }
    this.effects.spawnCommandBeacon(this.coopPingPos, hex);
    sound.playScan();
    this.pushCallout(
      `${sender}: ${labelMap[kind]}`,
      kind === 'help' ? 'crimson' : kind === 'sync_go' ? 'emerald' : 'gold',
      2.2
    );
  }

  public getLocalCoopPose(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    downed: boolean;
    downedTimer: number;
    crouching: boolean;
    sprinting: boolean;
  } {
    return {
      x: this.alphaPos.x,
      y: this.alphaPos.y,
      z: this.alphaPos.z,
      yaw: this.alphaFacingYaw,
      hp: Math.ceil(this.alphaHp),
      maxHp: this.alphaMaxHp,
      downed: this.localDowned,
      downedTimer: this.localDownedTimer,
      crouching: this.isCrouching,
      sprinting: this.isSprinting,
    };
  }

  public applyCoopAction(kind: string, targetId: string, _x: number, _y: number, _z: number): void {
    if (kind === 'revive') {
      this.applyPartnerReviveLocal();
    } else if (kind === 'bite' && targetId) {
      const h = this.humans.find((u) => u.id === targetId && u.alive);
      if (h) this.convertHumanByBite(h, h.injured);
    } else if (kind === 'go_a') {
      this.triggerGoA();
    } else if (kind === 'go_b') {
      this.triggerGoB();
    }
  }

  public getWorldSyncSnapshot(): string {
    return JSON.stringify({
      ba: this.baseAlerted ? 1 : 0,
      at: this.alarmTriggered ? 1 : 0,
      h: this.humans.map((u) => [
        u.id,
        u.alive ? 1 : 0,
        Math.round(u.hp),
        Math.round(u.pos.x * 10) / 10,
        Math.round(u.pos.z * 10) / 10,
        u.state,
      ]),
      z: this.zombies.map((u) => [
        u.id,
        u.alive ? 1 : 0,
        u.active ? 1 : 0,
        Math.round(u.hp),
        Math.round(u.pos.x * 10) / 10,
        Math.round(u.pos.z * 10) / 10,
      ]),
      o: this.obstacles
        .filter((o) => o.destroyed || o.isOpen || !o.alarmActive || !o.powered)
        .map((o) => [
          o.def.id,
          o.destroyed ? 1 : 0,
          o.isOpen ? 1 : 0,
          o.alarmActive ? 1 : 0,
          o.powered ? 1 : 0,
        ]),
    });
  }

  public applyWorldSyncSnapshot(json: string): void {
    if (!json || this.coopIsHost) return;
    try {
      const data = JSON.parse(json) as {
        ba?: number;
        at?: number;
        h?: [string, number, number, number, number, HumanEntity['state']][];
        o?: [string, number, number, number, number][];
      };
      if (typeof data.ba === 'number') this.baseAlerted = data.ba === 1;
      if (typeof data.at === 'number') this.alarmTriggered = data.at === 1;
      if (Array.isArray(data.h)) {
        for (const [id, alive, hp, x, z, state] of data.h) {
          const u = this.humans.find((hh) => hh.id === id);
          if (!u) continue;
          if (alive === 0 && u.alive) {
            this.killHumanNoConvert(u);
          } else {
            u.hp = hp;
            u.pos.x = THREE.MathUtils.lerp(u.pos.x, x, 0.45);
            u.pos.z = THREE.MathUtils.lerp(u.pos.z, z, 0.45);
            u.state = state;
          }
        }
      }
      if (Array.isArray(data.o)) {
        for (const [id, destroyed, isOpen, alarmActive, powered] of data.o) {
          const obs = this.obstacles.find((oo) => oo.def.id === id);
          if (!obs) continue;
          if (destroyed === 1 && !obs.destroyed) {
            obs.destroyed = true;
            obs.handle.setDestroyed?.();
          }
          if (isOpen === 1 && !obs.isOpen) {
            obs.isOpen = true;
            obs.handle.setGateOpen?.(true);
          }
          if (alarmActive === 0 && obs.alarmActive) {
            obs.alarmActive = false;
            obs.handle.setGeneratorActive?.(false);
          }
          if (powered === 0 && obs.powered) {
            obs.powered = false;
            obs.generatorActive = false;
            obs.handle.setGeneratorActive?.(false);
          }
        }
      }
    } catch {
      // ignore malformed snapshot packet
    }
  }

  private updateCoopRuntime(dt: number): void {
    if (this.localDowned) {
      this.localDownedTimer = Math.max(0, this.localDownedTimer - dt);
      if (this.localDownedTimer <= 0 || this.partnerDowned) {
        this.localDowned = false;
        this.phase = 'defeat';
        if (this.blueprintGridMesh) this.blueprintGridMesh.visible = false;
        sound.playDefeat();
        this.triggerBark('ALPHA Z', 'Both operatives down. Pulling back to Haven.', 'alert', 3.6);
      }
    }

    if (this.partnerRig) {
      this.partnerRig.group.visible = this.partnerConnected;
      if (this.partnerConnected) {
        const prev = this.partnerRig.group.position;
        const speed = prev.distanceTo(this.partnerPos) / Math.max(0.016, dt);
        prev.lerp(this.partnerPos, Math.min(1, dt * 14));
        this.partnerRig.group.rotation.y = angleLerp(
          this.partnerRig.group.rotation.y,
          this.partnerYaw,
          Math.min(1, dt * 14)
        );
        const anim: RigAnimState = this.partnerDowned
          ? 'injured'
          : speed > 0.25
            ? this.partnerCrouching
              ? 'crouch'
              : 'move'
            : this.partnerCrouching
              ? 'crouch'
              : 'idle';
        this.partnerRig.update(dt, Math.min(8, speed), anim, this.animTime);
      }
    }

    if (this.partnerRingMesh) {
      this.partnerRingMesh.visible = this.partnerConnected;
      if (this.partnerConnected) {
        this.partnerRingMesh.position.set(
          this.partnerPos.x,
          this.partnerPos.y + 0.08,
          this.partnerPos.z
        );
        const mat = this.partnerRingMesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(this.partnerDowned ? 0xef4444 : 0x38bdf8);
        const pulse = this.partnerDowned ? 1.15 + Math.sin(this.animTime * 8) * 0.2 : 1.0;
        this.partnerRingMesh.scale.setScalar(pulse);
      }
    }

    if (this.coopPingTimer > 0) {
      this.coopPingTimer = Math.max(0, this.coopPingTimer - dt);
      if (this.coopPingMesh) {
        this.coopPingMesh.visible = this.coopPingTimer > 0;
        this.coopPingMesh.rotation.y += dt * 2.2;
      }
    }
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
    sound.setTensionLevel(0);

    this.clearPreviewGhosts();
    this.clearGroup(this.buildingGroup);
    this.clearGroup(this.obstacleGroup);
    this.clearGroup(this.entityGroup);
    this.clearGroup(this.perimeterGroup);
    this.clearGroup(this.powerLineGroup);
    this.clearGroup(this.c4Group);
    this.clearGroup(this.envGroup);
    if (this.warmupGroup) {
      this.clearGroup(this.warmupGroup);
      this.scene.remove(this.warmupGroup);
      this.warmupGroup = null;
    }

    this.events.clear();
    this.effects.dispose();
    this.fogOfWar.dispose();
    this.lighting.dispose();
    this.fpsViewmodel.dispose();

    this.buildings = [];
    this.obstacles = [];
    this.humans = [];
    this.zombies = [];
    this.plantedC4 = [];
    this.ventFloodlights = [];
    this.sniperLasers.clear();
    this.orders = [];
    this.scannedIds.clear();
  }
}
