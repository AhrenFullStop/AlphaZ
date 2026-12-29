// Shared immutable contracts for ALPHA Z — 5/5 Story, Living Far Cry Outposts, Verticality & Clash-of-Clans Drop Overhaul.

export type ZombieClass = 'normie' | 'crawler' | 'skittish' | 'brute' | 'kamikaze';
export type HeroMood = 'fed' | 'hungry' | 'starving' | 'ravenous';
export type CoopPingKind = 'spot' | 'breach' | 'sync_go' | 'help';
export type VoiceMode = 'open' | 'ptt' | 'muted';

export type WeatherTimeId = 'golden_hour' | 'amber_fog' | 'neon_rain' | 'blackout_night';
export type OutpostObjectiveType =
  | 'escape'
  | 'clear'
  | 'heist'
  | 'assassinate'
  | 'grid_sabotage'
  | 'convoy_ambush'
  | 'final_siege';
export type WeaponModSlot = 'optic' | 'barrel' | 'payload';
export type WeaponModId =
  | 'std_optic'
  | 'reflex_lock'
  | 'thermal_optic'
  | 'std_barrel'
  | 'whisper_can'
  | 'breach_choke'
  | 'std_payload'
  | 'spore_rounds'
  | 'emp_rounds';
export type HeroTraitId =
  | 'night_owl'
  | 'pyromaniac'
  | 'silent_steps'
  | 'bullet_sponge'
  | 'adrenaline'
  | 'acid_blood';
export type ViralStrainId = 'standard' | 'acid' | 'cryo' | 'emp';
export type BaseJobStation = 'radio_dish' | 'scrap_forge' | 'mutagen_vat' | 'perimeter_watch';
export type AlphaPerkId =
  | 'cannibal_clotting'
  | 'night_person'
  | 'bloody_mess'
  | 'ghost_haven'
  | 'demo_savant'
  | 'alpha_dominance';
export type FactionAlignment = 'neutral' | 'elena_alliance' | 'apex_dominion';
export type OutpostModifierId = 'one_life' | 'total_blackout' | 'ironman_no_alarm';
export type RadiantEventKind = 'downed_chopper' | 'specimen_convoy' | 'bio_hunters';

export interface MasteryTracks {
  predator: number;
  marksman: number;
  packAlpha: number;
}

export interface EquippedWeaponMods {
  optic: WeaponModId;
  barrel: WeaponModId;
  payload: WeaponModId;
}

export interface StoryChoice {
  id: string;
  label: string;
  sublabel: string;
  alignment: FactionAlignment;
}

export type HumanArchetype =
  | 'civilian'
  | 'guard'
  | 'shotgunner'
  | 'sniper'
  | 'pyro'
  | 'heavy'
  | 'officer'
  | 'raider'
  | 'nemesis_dale'
  | 'nemesis_mara';
export type WeaponId = 'none' | 'pistol' | 'shotgun' | 'syringe' | 'crossbow' | 'flare';
export type GoCode = 'start' | 'A' | 'B';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export type AppScreen = 'main_menu' | 'story_intro' | 'lair_hub' | 'mission' | 'debrief';
export type LairTab = 'garage' | 'war_table' | 'mutagen_bench' | 'roster';

export type HudButtonId =
  | 'comp_a'
  | 'comp_b'
  | 'act'
  | 'crouch'
  | 'lens'
  | 'pause'
  | 'minimap';

export interface HudButtonSlot {
  /** Button center X as % of viewport width (0..100). */
  xPct: number;
  /** Button center Y as % of viewport height (0..100). */
  yPct: number;
  /** Button diameter as % of viewport height (6..46). */
  sizePct: number;
}

export type HudLayout = Record<HudButtonId, HudButtonSlot>;
export type BiomeTheme =
  | 'detention'
  | 'lumberyard'
  | 'strip_mall'
  | 'suburban'
  | 'substation'
  | 'industrial';
export type MissionPhase =
  | 'scout'
  | 'blueprint'
  | 'raid'
  | 'tactical_pause'
  | 'go_cinematic'
  | 'captured'
  | 'victory'
  | 'defeat';

export interface Vec2 {
  x: number;
  z: number;
}

export interface StoryBeat {
  id: string;
  speaker: string;
  roleTag: string;
  portrait: 'cole' | 'elena' | 'dale' | 'mara' | 'radio' | 'shopkeeper';
  text: string;
  broll?: 'evac_gate' | 'valley_outpost' | 'horde_rising';
  choices?: StoryChoice[];
}

export interface HeroSkillNode {
  id: string;
  heroId: ZombieClass;
  name: string;
  shortDesc: string;
  tier: 0 | 1 | 2;
  /** X position 0..100 for interactive SVG tree layout */
  treeX: number;
  /** Y position 0..100 for interactive SVG tree layout */
  treeY: number;
  requires: string[];
  supplyCost: number;
  mutagenCost: number;
  hpBonus?: number;
  speedBonus?: number;
  damageBonus?: number;
  stealthBonus?: number;
  blastRadiusBonus?: number;
  sabotageSpeedBonus?: number;
}

export interface HeroCosmeticSpec {
  id: string;
  heroId: ZombieClass;
  name: string;
  tagline: string;
  supplyCost: number;
  accentHex: string;
}

export interface ZombieClassSpec {
  id: ZombieClass;
  name: string;
  defaultCallsign: string;
  shortTag: string;
  role: string;
  pros: string;
  cons: string;
  color: string;
  hexColor: number;
  maxHp: number;
  speed: number;
  damage: number;
  upkeep: number;
  evolveMutagenCost: number;
  canBreakWalls: boolean;
  canCrawlVents: boolean;
  canSabotageEquipment: boolean;
  isKamikaze: boolean;
  raisesImmediateAlarm: boolean;
  stealthNoiseMult: number;
  unlockStrongholdId: string;
  upgradeCostSupplies: [number, number];
  upgradeCostMutagen: [number, number];
  ravenousMutagenCost: number;
}

export interface HeroZombieState {
  id: ZombieClass;
  callsign: string;
  unlocked: boolean;
  level: 1 | 2 | 3 | 4 | 5;
  /** Battle XP earned from Outpost raids, Tag Combos & Roaming Patrol Hunts. */
  xp: number;
  /** Raids won with this Hero. */
  battlesWon: number;
  /** 0..100 satiety; >=70 well-fed, 35..69 hungry, <35 starving (or RAVENOUS if mutation unlocked!) */
  hunger: number;
  ravenousUnlocked: boolean;
  raidsCompleted: number;
  kills: number;
  unlockedSkills: string[];
  unlockedCosmetics: string[];
  equippedCosmetic: string;
  equippedTrait?: HeroTraitId;
  viralStrain?: ViralStrainId;
  baseJob?: BaseJobStation | null;
}

export interface AlphaUpgradeSpec {
  id: string;
  name: string;
  statTag: string;
  supplyCost: number;
  mutagenCost: number;
  requiresStrongholdId?: string;
  unlocksWeapon?: WeaponId;
  category: 'stealth' | 'body' | 'optics' | 'firearm' | 'explosive';
}

export type ObstacleKind =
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
  | 'supply_cache'
  | 'campfire'
  | 'alarm_post'
  | 'armory'
  | 'ladder'
  | 'lamp_pole'
  | 'barrier'
  | 'feral_cage'
  | 'oil_slick'
  | 'intel_log';

export interface ObstacleDef {
  id: string;
  kind: ObstacleKind;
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
  /** Whether initially locked (can be unlocked by Alpha Z / legless Crawler or blown with C4) */
  locked?: boolean;
  /** Optional building ID if this obstacle is inside an enterable building */
  interiorOfBuildingId?: string;
  /** For ladders: target elevation Y and landing position at top of rooftop/watchtower */
  climbTargetY?: number;
  climbTopPos?: Vec2;
  /** Optional short map tag */
  tagLabel?: string;
  /** Optional lore log ID for intel_log props */
  loreLogId?: string;
}

/**
 * Defines an enterable building with a roof cutaway (when Alpha Z enters)
 * AND a walkable rooftop elevation (when Alpha Z climbs a ladder onto it!).
 */
export interface BuildingInteriorDef {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  wallHeight: number;
  roofStyle: 'pitched' | 'flat_industrial';
  /** Whether Alpha Z can climb onto and walk across this building's roof */
  rooftopWalkable?: boolean;
  lampOffset?: Vec2;
}

export interface GuardDef {
  id: string;
  archetype: HumanArchetype;
  name?: string;
  patrol: Vec2[];
  alertPatrol?: Vec2[];
  visionRange: number;
  visionHalfAngleDeg: number;
  watchtowerId?: string;
  interiorOfBuildingId?: string;
  /** Optional rooftop elevation Y if stationed on a walkable building roof */
  rooftopBuildingId?: string;
  /** For civilians warming at a campfire */
  campfireId?: string;
}

export interface LevelDef {
  id: string;
  region: 1 | 2;
  regionName: string;
  order: number;
  name: string;
  shortName: string;
  biomeTheme?: BiomeTheme;
  defaultWeather?: WeatherTimeId;
  objectiveType?: OutpostObjectiveType;
  rareTargetName?: string;
  rareTargetTitle?: string;
  rareTargetTrait?: HeroTraitId;
  loreLogId?: string;
  isStragglerHunt?: boolean;
  /** Mission 1 / Escape forces solo start (0 zombies) */
  forceSoloStart?: boolean;
  /** Prologue escape mission where Cole wakes weak and escapes Quarantine Block B */
  isPrologueEscape?: boolean;
  /** Mission completion mode: reach escapeZone or capture outpost */
  objectiveMode?: 'escape' | 'capture';
  escapeZone?: { x: number; z: number; radius: number };
  /** Starting max HP override for weakened prologue state */
  weakStartHp?: number;
  /** Movement speed multiplier for weakened prologue state */
  weakSpeedMult?: number;
  soloFriendly: boolean;
  mapWidth: number;
  mapDepth: number;
  mapPin: { x: number; y: number };
  recommendedClasses: ZombieClass[];
  rewardSupplies: number;
  rewardMutagen: number;
  /** Starting C4 charges granted/available on this mission */
  startingC4?: number;
  unlocksWeaponNote?: string;
  nemesisId?: 'dale' | 'mara';
  briefingLine: string;
  introBeats?: StoryBeat[];
  victoryBeats?: StoryBeat[];
  radioAftermath: string;
  playerSpawn: Vec2;
  /** Compound perimeter bounds for Clash-of-Clans 360-degree drop validation */
  compoundBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  buildings: BuildingInteriorDef[];
  obstacles: ObstacleDef[];
  guards: GuardDef[];
}

export interface HordeCounts {
  normie: number;
  crawler: number;
  skittish: number;
  brute: number;
  kamikaze: number;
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
  hudLayout?: HudLayout;
}

export interface UnlockedFeatures {
  bite: boolean;
  lure: boolean;
  scan: boolean;
  radar: boolean;
  lairHub: boolean;
  blueprintDrops: boolean;
  mutagenBench: boolean;
  explosives: boolean;
  firearms: boolean;
}

export interface SaveState {
  version: number;
  introSeen: boolean;
  supplies: number;
  mutagen: number;
  bioFeed: number;
  c4Stock: number;
  roster: HordeCounts;
  heroes: Record<ZombieClass, HeroZombieState>;
  selectedHeroes: ZombieClass[];
  upgrades: string[];
  unlockedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  unlockedFeatures: UnlockedFeatures;
  records: Record<string, StrongholdRecord>;
  adaptation: AdaptationState;
  settings: GameSettings;
  lastRadioTicker: string;
  discoveredHeroes?: ZombieClass[];
  worldMapNodeId?: string;
  activeConvoyLevelId?: string;
  weaponMods?: EquippedWeaponMods;
  unlockedWeaponMods?: WeaponModId[];
  perks?: AlphaPerkId[];
  capturedTraits?: HeroTraitId[];
  unlockedStrains?: ViralStrainId[];
  factionAlignment?: FactionAlignment;
  mastery?: MasteryTracks;
  discoveredLogs?: string[];
  selectedWeather?: WeatherTimeId | null;
  activeModifiers?: OutpostModifierId[];
  activeRadiantEvent?: RadiantEventKind;
}

/**
 * Clash-of-Clans style direct drop order:
 * Drop any Hero Zombie ANYWHERE along the outer perimeter (dropPos) and optionally aim at a scanned target!
 */
export interface BlueprintOrder {
  id: string;
  zombieClass: ZombieClass;
  count: number;
  dropPos: Vec2;
  targetPos: Vec2;
  targetObstacleId?: string;
  targetLabel?: string;
  goCode: GoCode;
}

/**
 * Persistent scanned intel pin shown on the Top-Down Map once Alpha Z spots/scans it!
 */
export interface ScannedIntelPin {
  id: string;
  kind: 'alarm' | 'armory' | 'weak_wall' | 'gate' | 'vent' | 'generator' | 'propane' | 'campfire' | 'ladder' | 'sniper' | 'nemesis';
  label: string;
  x: number;
  z: number;
  screenX: number; // 0..1 normalized viewport
  screenY: number; // 0..1 normalized viewport
  disabled?: boolean;
}

export interface ActiveBark {
  speaker: string;
  text: string;
  tone: 'alpha' | 'human' | 'nemesis' | 'alert' | 'story';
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
  civiliansTurned: number;
  humansShot: number;
  crawlersCreatedFromBlast: number;
  zombiesLost: number;
  survivingSquad: HordeCounts;
  gainedNormies: number;
  gainedCrawlers: number;
  bioFeedGained?: number;
  unlockedHeroClass?: ZombieClass;
  bonusSuppliesLooted: number;
  spottedDuringScout: boolean;
  alarmTriggered: boolean;
  suppliesEarned: number;
  mutagenEarned: number;
  upkeepPaid: number;
  unfedLost: number;
  grade: 'S' | 'A' | 'B' | 'C';
  badges: string[];
  alphaDebrief: string;
  radioHeadline: string;
  victoryBeats?: StoryBeat[];
  newlyUnlockedFeature?: string;
  newlyUnlockedWeapon?: WeaponId;
  capturedTrait?: HeroTraitId;
  discoveredLogTitle?: string;
  baseJobSupplies?: number;
  baseJobMutagen?: number;
  masteryDelta?: MasteryTracks;
  factionAlignment?: FactionAlignment;
}

export type InteractKind =
  | 'generator'
  | 'gate'
  | 'cache'
  | 'propane'
  | 'alarm'
  | 'armory'
  | 'ladder'
  | 'plant_c4'
  | 'feral_cage'
  | 'intel_log'
  | 'team_up'
  | 'revive_partner'
  | null;

export interface RadarBlip {
  dx: number;
  dz: number;
  kind:
    | 'guard'
    | 'civilian'
    | 'sniper'
    | 'nemesis'
    | 'normie'
    | 'crawler'
    | 'skittish'
    | 'brute'
    | 'kamikaze'
    | 'partner'
    | 'ping'
    | 'alarm'
    | 'cache'
    | 'beacon';
  yaw?: number;
  alerted?: boolean;
  suspicious?: boolean;
}

export interface RadarBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface RadarSnapshot {
  playerYaw: number;
  playerX: number;
  playerZ: number;
  range: number;
  buildings: RadarBuilding[];
  blips: RadarBlip[];
}

export interface TacticalCallout {
  id: number;
  text: string;
  tone: 'emerald' | 'gold' | 'crimson' | 'cyan';
}

export interface CoopHUDInfo {
  active: boolean;
  roomCode: string;
  isHost: boolean;
  partnerConnected: boolean;
  partnerCallsign: string;
  partnerHp: number;
  partnerMaxHp: number;
  partnerDowned: boolean;
  partnerDownedTimer: number;
  partnerSpeaking: boolean;
  localDowned: boolean;
  localDownedTimer: number;
  localSpeaking: boolean;
  voiceMode: VoiceMode;
  voiceConnected: boolean;
  voiceError: string | null;
  pingMs: number;
  pttActive?: boolean;
}

export interface DeployedHeroHUD {
  id: ZombieClass;
  callsign: string;
  hp: number;
  maxHp: number;
  hunger: number;
  mood: HeroMood;
  alive: boolean;
  state: string;
  slot?: 'A' | 'B';
}

export interface WorldHeroTrackerHUD {
  id: ZombieClass;
  callsign: string;
  slot: 'A' | 'B';
  color: string;
  state: string;
  hpRatio: number;
  distanceM: number;
  screenX: number; // 0..1 normalized viewport
  screenY: number; // 0..1 normalized viewport
  offscreen: boolean;
  staged: boolean;
}

export interface BlueprintHeroPinHUD {
  orderId: string;
  zombieClass: ZombieClass;
  callsign: string;
  slot: 'A' | 'B';
  color: string;
  dropScreenX: number;
  dropScreenY: number;
  targetScreenX: number;
  targetScreenY: number;
  targetLabel?: string;
}

export interface MissionHUDState {
  phase: MissionPhase;
  levelId: string;
  levelName: string;
  isTutorialMission: boolean;
  tutorialHint: string | null;
  alphaHp: number;
  alphaMaxHp: number;
  suspicion: number; // 0..1
  baseAlerted: boolean;
  alarmTriggered: boolean;
  alarmsRemaining: number;
  isCrouching: boolean;
  isSprinting: boolean;
  isDiving: boolean;
  elevationY: number;
  inShadow: boolean;
  /** 0 (pitch shadow) to 1 (fully lit under floodlight/lamp) */
  illumination?: number;
  insideBuildingLabel: string | null;
  humansRemaining: number;
  humansTotal: number;
  civiliansRemaining: number;
  hordeAlive: HordeCounts;
  totalHordeAlive: number;
  stagedUnassigned: HordeCounts;
  orders: BlueprintOrder[];
  scannedPins: ScannedIntelPin[];
  blueprintHeroPins?: BlueprintHeroPinHUD[];
  goACount: number;
  goBCount: number;
  goAFired: boolean;
  goBFired: boolean;
  goAHeroClass?: ZombieClass | null;
  goBHeroClass?: ZombieClass | null;
  craneWatchingSlot?: 'A' | 'B' | null;
  pauseRouteSlot?: 'all' | 'A' | 'B';
  canBite: boolean;
  biteIsStealth: boolean;
  biteTargetLabel: string;
  canInteract: boolean;
  interactKind: InteractKind;
  interactLabel: string;
  c4Available: number;
  c4PlantedCount: number;
  equippedWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
  ammo: number;
  maxAmmo: number;
  activeBark: ActiveBark | null;
  scoutedPercent: number;
  activeCounters: string[];
  slowMoActive: boolean;
  goCinematicLabel: string;
  blueprintUnlocked: boolean;
  isAiming?: boolean;
  aimLocked?: boolean;
  aimHeadLocked?: boolean;
  aimLockProgress?: number;
  isJumping?: boolean;
  infectedDownedCount?: number;
  outpostCaptured?: boolean;
  lootRemaining?: number;
  risenRecruitsCount?: number;
  zoneName?: string;
  worldMapAvailable?: boolean;
  hitAngle?: number | null;
  hitMarkerActive?: boolean;
  hitMarkerHeadshot?: boolean;
  awarenessAngle?: number | null;
  awarenessLevel?: number;
  callout?: TacticalCallout | null;
  radarData?: RadarSnapshot | null;
  isFirstPerson?: boolean;
  pointerLocked?: boolean;
  aimAssistActive?: boolean;
  biteUnlocked?: boolean;
  lureUnlocked?: boolean;
  scanUnlocked?: boolean;
  radarUnlocked?: boolean;
  c4Unlocked?: boolean;
  objectiveMode?: 'escape' | 'capture';
  escapeDistanceM?: number;
  playerRank?: number;
  bioFeedEarned?: number;
  deployedHeroes?: DeployedHeroHUD[];
  heroTrackers?: WorldHeroTrackerHUD[];
  coop?: CoopHUDInfo | null;
  /** Prone crawl stance (activated by holding Crouch button). */
  isProne?: boolean;
  /** Far Cry 3 Recon Binoculars / Tactical Lens zoom active. */
  isLensActive?: boolean;
  /** Active Hold-to-Aim companion order slot (while holding A or B and looking at a target). */
  aimOrderSlot?: 'A' | 'B' | null;
  /** Live label of what Cole's reticle is aiming at while holding A or B. */
  aimOrderLabel?: string;
  /** Unified contextual Act button label (e.g. STEALTH BITE, STRIKE, SHOOT, SABOTAGE, PLAN ATTACK). */
  actLabel?: string;
  /** Unified contextual Act button semantic kind. */
  actKind?: 'bite' | 'stealth_bite' | 'shoot' | 'interact' | 'detonate' | 'lure' | 'plan' | 'extract';
  /** Objective text placed right of minimap top-left. */
  objectiveText?: string;
  /** Punchy 2-Zombie Tag-Team Combo banner (non-blocking). */
  activeComboBanner?: { id: number; title: string; subtitle: string; color: string } | null;
  /** True when a compound generator has been cut, plunging outdoor lights into blackout. */
  blackoutActive?: boolean;
  /** Fallout V.A.T.S.-style Alpha Reflex slow-mo gauge (0..100) and active state. */
  reflexGauge?: number;
  reflexActive?: boolean;
  reflexWeakpoints?: Array<{
    id: string;
    label: string;
    screenX: number;
    screenY: number;
    kind: 'head' | 'radio' | 'tank' | 'kneecap' | 'padlock';
  }>;
  /** Borderlands-style 0.85s freeze-frame comic Boss / Rare Target Title Card. */
  bossTitleCard?: { id: number; name: string; title: string; color: string } | null;
  /** Crisp world/screen comic impact word burst (HEADSHOT!, SMASH!, BERSERK!, DFA!). */
  comicBurst?: { id: number; text: string; color: string; screenX: number; screenY: number } | null;
  /** Hero Overdrive charge (0..1) and readiness for Slots A/B. */
  overdriveChargeA?: number;
  overdriveChargeB?: number;
  overdriveReadyA?: boolean;
  overdriveReadyB?: boolean;
  /** Far Cry chain takedown window seconds remaining. */
  chainTakedownTimer?: number;
  /** Palworld 1-button companion Team-Up label when standing near a hero. */
  teamUpAvailable?: { slot: 'A' | 'B'; label: string } | null;
  /** Active time-of-day / weather mood. */
  weatherId?: WeatherTimeId;
  /** Mission-specific objective badge (e.g., SABOTAGE 2 BREAKERS, ASSASSINATE VANCE). */
  activeObjectiveLabel?: string;
  /** Guard radio chatter bubble text. */
  radioChatter?: { id: number; text: string; screenX: number; screenY: number } | null;
  /** True when player is inside an enterable building holding an unscanned intel log. */
  intelLogFound?: string | null;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1
  sprintHeld: boolean;
  crouchHeld: boolean;
  proneHeld?: boolean;
  scanHeld: boolean;
  cameraDeltaX: number;
  cameraDeltaY: number;
  primaryHeld?: boolean;
  adsHeld?: boolean;
  touchMode?: boolean;
}
