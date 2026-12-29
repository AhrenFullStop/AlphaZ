import {
  ALPHA_UPGRADES,
  MAX_HERO_DEPLOY_SOLO,
  ZOMBIE_CLASSES,
  ZOMBIE_CLASS_ORDER,
  HERO_COSMETICS,
  HERO_SKILL_TREES,
  HERO_XP_THRESHOLDS,
  createInitialHeroes,
  getHeroLevelFromXp,
  getHeroMood,
} from '../data/classes';
import {
  ALPHA_DEBRIEF_LINES,
  DEFEAT_DEBRIEF_LINES,
  RETREAT_DEBRIEF_LINES,
  SOLO_DEBRIEF_LINE,
  pickRandom,
} from '../data/dialogue';
import { CAMPAIGN_LEVELS, getLevelById } from '../data/levels';
import { DEFAULT_WEAPON_MODS, WEAPON_MODS } from '../data/weapons';
import { ALPHA_PERKS, VIRAL_STRAINS, getBaseJobBonuses } from '../data/perks';
import { OUTPOST_MODIFIERS, RADIANT_EVENT_POOL, getLoreLogById } from '../data/territory';
import type {
  AdaptationState,
  AlphaPerkId,
  BaseJobStation,
  FactionAlignment,
  GameSettings,
  HeroTraitId,
  HeroZombieState,
  HordeCounts,
  HudButtonId,
  HudLayout,
  LevelDef,
  MasteryTracks,
  OutpostModifierId,
  RaidSummary,
  SaveState,
  StrongholdRecord,
  UnlockedFeatures,
  ViralStrainId,
  WeaponId,
  WeaponModId,
  WeatherTimeId,
  ZombieClass,
} from '../types';

const STORAGE_KEY = 'alpha_z_save_v3';

/**
 * User-specified exact Mobile Two-Thumb Landscape HUD defaults.
 * Positions are button centres (% of screen width / height); sizes are diameters (% of screen height).
 */
export const DEFAULT_HUD_LAYOUT: HudLayout = {
  comp_a: { xPct: 13.8, yPct: 54.7, sizePct: 13.6 },
  comp_b: { xPct: 22.9, yPct: 62.8, sizePct: 12.2 },
  act: { xPct: 71.9, yPct: 67.8, sizePct: 15.8 },
  crouch: { xPct: 66.5, yPct: 90.8, sizePct: 16.1 },
  lens: { xPct: 92.1, yPct: 51.1, sizePct: 13.9 },
  pause: { xPct: 89.0, yPct: 10.0, sizePct: 12.0 },
  minimap: { xPct: 9.0, yPct: 19.0, sizePct: 34.0 },
};

const HUD_BUTTON_IDS: HudButtonId[] = [
  'comp_a',
  'comp_b',
  'act',
  'crouch',
  'lens',
  'pause',
  'minimap',
];

export function cloneHudLayout(layout?: Partial<HudLayout>): HudLayout {
  const out = {} as HudLayout;
  for (const id of HUD_BUTTON_IDS) {
    const def = DEFAULT_HUD_LAYOUT[id];
    const raw = layout?.[id];
    const xPct = typeof raw?.xPct === 'number' && Number.isFinite(raw.xPct) ? Math.max(3, Math.min(97, raw.xPct)) : def.xPct;
    const yPct = typeof raw?.yPct === 'number' && Number.isFinite(raw.yPct) ? Math.max(5, Math.min(95, raw.yPct)) : def.yPct;
    const sizePct = typeof raw?.sizePct === 'number' && Number.isFinite(raw.sizePct) ? Math.max(7, Math.min(44, raw.sizePct)) : def.sizePct;
    out[id] = { xPct: Number(xPct.toFixed(1)), yPct: Number(yPct.toFixed(1)), sizePct: Number(sizePct.toFixed(1)) };
  }
  return out;
}
const SAVE_VERSION = 3;

const GRADE_RANK: Record<'S' | 'A' | 'B' | 'C', number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

export interface ApplyRaidResultParams {
  level: LevelDef;
  deployed: HordeCounts;
  surviving: HordeCounts;
  victory: boolean;
  retreated: boolean;
  durationSec: number;
  humansBitten: number;
  civiliansTurned?: number;
  humansShot: number;
  crawlersCreatedFromBlast: number;
  bonusSuppliesLooted?: number;
  spottedDuringScout: boolean;
  alarmTriggered?: boolean;
  nemesisBitten?: boolean;
  nemesisEscaped?: boolean;
  heroKills?: Partial<Record<ZombieClass, number>>;
  bonusComboXp?: number;
  capturedTrait?: HeroTraitId;
  discoveredLogId?: string;
  masteryDelta?: Partial<MasteryTracks>;
}

export function createZeroHorde(): HordeCounts {
  return {
    normie: 0,
    crawler: 0,
    skittish: 0,
    brute: 0,
    kamikaze: 0,
  };
}

function createInitialUnlockedFeatures(): UnlockedFeatures {
  return {
    bite: false,
    lure: false,
    scan: false,
    radar: false,
    lairHub: false,
    blueprintDrops: false,
    mutagenBench: false,
    explosives: false,
    firearms: false,
  };
}

function deriveRosterFromHeroes(heroes: Record<ZombieClass, HeroZombieState>): HordeCounts {
  return {
    normie: heroes.normie.unlocked ? 1 : 0,
    crawler: heroes.crawler.unlocked ? 1 : 0,
    skittish: heroes.skittish.unlocked ? 1 : 0,
    brute: heroes.brute.unlocked ? 1 : 0,
    kamikaze: heroes.kamikaze.unlocked ? 1 : 0,
  };
}

function createInitialState(): SaveState {
  const heroes = createInitialHeroes();
  return {
    version: SAVE_VERSION,
    introSeen: false,
    supplies: 15,
    mutagen: 5,
    bioFeed: 2,
    c4Stock: 0,
    roster: deriveRosterFromHeroes(heroes),
    heroes,
    selectedHeroes: [],
    upgrades: [],
    unlockedWeapons: ['none'],
    equippedWeapon: 'none',
    unlockedFeatures: createInitialUnlockedFeatures(),
    records: {},
    adaptation: {
      classDeployCounts: createZeroHorde(),
      soloClears: 0,
      activeCounters: [],
      daleStatus: 'unmet',
      maraStatus: 'unmet',
    },
    settings: {
      quality: 'medium',
      soundEnabled: true,
      autoSkipCinematics: false,
      invertCameraX: false,
      hudLayout: cloneHudLayout(),
    },
    worldMapNodeId: 'haven_base',
    activeConvoyLevelId: 'hunt_overpass',
    lastRadioTicker: 'BLOCK B ALERT: Specimen Zero escaped north fence. All checkpoints on twilight watch.',
    weaponMods: { ...DEFAULT_WEAPON_MODS },
    unlockedWeaponMods: ['std_optic', 'std_barrel', 'std_payload'],
    perks: [],
    capturedTraits: [],
    unlockedStrains: ['standard'],
    factionAlignment: 'neutral',
    mastery: { predator: 0, marksman: 0, packAlpha: 0 },
    discoveredLogs: [],
    selectedWeather: null,
    activeModifiers: [],
    activeRadiantEvent: 'specimen_convoy',
  };
}

export function cloneHorde(h: Partial<HordeCounts> | undefined): HordeCounts {
  return {
    normie: Math.max(0, Math.floor(h?.normie ?? 0)),
    crawler: Math.max(0, Math.floor(h?.crawler ?? 0)),
    skittish: Math.max(0, Math.floor(h?.skittish ?? 0)),
    brute: Math.max(0, Math.floor(h?.brute ?? 0)),
    kamikaze: Math.max(0, Math.floor(h?.kamikaze ?? 0)),
  };
}

function cloneHeroes(heroes: Record<ZombieClass, HeroZombieState>): Record<ZombieClass, HeroZombieState> {
  const c = (h: HeroZombieState): HeroZombieState => ({
    ...h,
    unlockedSkills: [...(h.unlockedSkills ?? [])],
    unlockedCosmetics: [...(h.unlockedCosmetics ?? ['default'])],
  });
  return {
    normie: c(heroes.normie),
    crawler: c(heroes.crawler),
    skittish: c(heroes.skittish),
    brute: c(heroes.brute),
    kamikaze: c(heroes.kamikaze),
  };
}

function cloneState(state: SaveState): SaveState {
  const recordsCopy: Record<string, StrongholdRecord> = {};
  for (const [k, v] of Object.entries(state.records)) {
    recordsCopy[k] = { ...v };
  }
  const heroesCopy = cloneHeroes(state.heroes);
  return {
    version: state.version,
    introSeen: state.introSeen,
    supplies: state.supplies,
    mutagen: state.mutagen,
    bioFeed: state.bioFeed,
    c4Stock: state.c4Stock,
    roster: deriveRosterFromHeroes(heroesCopy),
    heroes: heroesCopy,
    selectedHeroes: [...state.selectedHeroes],
    upgrades: [...state.upgrades],
    unlockedWeapons: [...state.unlockedWeapons],
    equippedWeapon: state.equippedWeapon,
    unlockedFeatures: { ...state.unlockedFeatures },
    records: recordsCopy,
    adaptation: {
      classDeployCounts: cloneHorde(state.adaptation.classDeployCounts),
      soloClears: state.adaptation.soloClears,
      activeCounters: [...state.adaptation.activeCounters],
      daleStatus: state.adaptation.daleStatus,
      maraStatus: state.adaptation.maraStatus,
    },
    settings: { ...state.settings, hudLayout: cloneHudLayout(state.settings.hudLayout) },
    lastRadioTicker: state.lastRadioTicker,
    discoveredHeroes: [...(state.discoveredHeroes ?? [])],
    worldMapNodeId: state.worldMapNodeId === 'the_pit' ? 'haven_base' : state.worldMapNodeId ?? 'haven_base',
    activeConvoyLevelId: state.activeConvoyLevelId ?? 'hunt_overpass',
    weaponMods: { ...DEFAULT_WEAPON_MODS, ...(state.weaponMods ?? {}) },
    unlockedWeaponMods: [...(state.unlockedWeaponMods ?? ['std_optic', 'std_barrel', 'std_payload'])],
    perks: [...(state.perks ?? [])],
    capturedTraits: [...(state.capturedTraits ?? [])],
    unlockedStrains: [...(state.unlockedStrains ?? ['standard'])],
    factionAlignment: state.factionAlignment ?? 'neutral',
    mastery: {
      predator: state.mastery?.predator ?? 0,
      marksman: state.mastery?.marksman ?? 0,
      packAlpha: state.mastery?.packAlpha ?? 0,
    },
    discoveredLogs: [...(state.discoveredLogs ?? [])],
    selectedWeather: state.selectedWeather ?? null,
    activeModifiers: [...(state.activeModifiers ?? [])],
    activeRadiantEvent: state.activeRadiantEvent ?? 'specimen_convoy',
  };
}

function computeActiveCounters(adaptation: AdaptationState): string[] {
  const counters: string[] = [];
  if (adaptation.classDeployCounts.brute >= 3) counters.push('Steel Braces');
  if (adaptation.classDeployCounts.crawler >= 3) counters.push('Vent Lights');
  if (adaptation.classDeployCounts.normie >= 5) counters.push('Extra Shotguns');
  if (adaptation.soloClears >= 2) counters.push('Double Patrols');
  return counters;
}

export class SaveStore {
  private state: SaveState;
  private listeners = new Set<(state: SaveState) => void>();

  constructor() {
    this.state = this.loadFromStorage();
  }

  private loadFromStorage(): SaveState {
    const fallback = createInitialState();
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return fallback;
      }
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      if (!parsed || typeof parsed !== 'object' || parsed.version !== SAVE_VERSION) {
        return fallback;
      }

      const unlockedWeapons: WeaponId[] = Array.isArray(parsed.unlockedWeapons)
        ? (Array.from(new Set(['none', ...parsed.unlockedWeapons])) as WeaponId[])
        : ['none'];

      const equippedWeapon: WeaponId =
        parsed.equippedWeapon && unlockedWeapons.includes(parsed.equippedWeapon)
          ? parsed.equippedWeapon
          : 'none';

      const mergedAdaptation: AdaptationState = {
        classDeployCounts: cloneHorde(parsed.adaptation?.classDeployCounts),
        soloClears: typeof parsed.adaptation?.soloClears === 'number' ? parsed.adaptation.soloClears : 0,
        activeCounters: [],
        daleStatus: parsed.adaptation?.daleStatus ?? 'unmet',
        maraStatus: parsed.adaptation?.maraStatus ?? 'unmet',
      };
      mergedAdaptation.activeCounters = computeActiveCounters(mergedAdaptation);

      const records = parsed.records && typeof parsed.records === 'object' ? { ...parsed.records } : {};
      const rawFeatures: Partial<UnlockedFeatures> = parsed.unlockedFeatures ?? {};
      const clearedEscape = Boolean(records['r0_escape_pen']?.cleared);
      const clearedOakridge = Boolean(records['r1_s1_oakridge']?.cleared);
      const clearedMillbrook = Boolean(records['r1_s2_strip_mall']?.cleared);
      const clearedPinecrest = Boolean(records['r1_s3_pinecrest_hoa']?.cleared);
      const clearedSubstation = Boolean(records['r2_s4_substation']?.cleared);
      const hasLegacyLair = Boolean(rawFeatures.lairHub || clearedEscape || clearedOakridge);

      const mergedFeatures: UnlockedFeatures = {
        ...createInitialUnlockedFeatures(),
        ...rawFeatures,
        bite: rawFeatures.bite ?? hasLegacyLair,
        lure: rawFeatures.lure ?? hasLegacyLair,
        scan: rawFeatures.scan ?? clearedOakridge,
        radar: rawFeatures.radar ?? clearedOakridge,
      };

      const heroes = createInitialHeroes();
      const rawHeroes = parsed.heroes as Partial<Record<ZombieClass, Partial<HeroZombieState>>> | undefined;
      for (const cls of ZOMBIE_CLASS_ORDER) {
        const rh = rawHeroes?.[cls];
        if (rh) {
          heroes[cls] = {
            id: cls,
            callsign: typeof rh.callsign === 'string' && rh.callsign.trim() ? rh.callsign.trim().slice(0, 12) : ZOMBIE_CLASSES[cls].defaultCallsign,
            unlocked: Boolean(rh.unlocked),
            level: ([1, 2, 3, 4, 5].includes(rh.level as number) ? (rh.level as 1 | 2 | 3 | 4 | 5) : 1),
            xp: typeof rh.xp === 'number' && Number.isFinite(rh.xp)
              ? Math.max(0, Math.floor(rh.xp))
              : HERO_XP_THRESHOLDS[([1, 2, 3, 4, 5].includes(rh.level as number) ? (rh.level as 1 | 2 | 3 | 4 | 5) : 1)],
            battlesWon: typeof rh.battlesWon === 'number' && Number.isFinite(rh.battlesWon) ? Math.max(0, Math.floor(rh.battlesWon)) : 0,
            hunger: typeof rh.hunger === 'number' && Number.isFinite(rh.hunger) ? Math.max(0, Math.min(100, Math.round(rh.hunger))) : 90,
            ravenousUnlocked: Boolean(rh.ravenousUnlocked),
            raidsCompleted: typeof rh.raidsCompleted === 'number' ? Math.max(0, Math.floor(rh.raidsCompleted)) : 0,
            kills: typeof rh.kills === 'number' ? Math.max(0, Math.floor(rh.kills)) : 0,
            unlockedSkills: Array.isArray(rh.unlockedSkills)
              ? rh.unlockedSkills.filter((id): id is string => typeof id === 'string' && HERO_SKILL_TREES[cls].some((n) => n.id === id))
              : [],
            unlockedCosmetics: Array.from(
              new Set([
                'default',
                ...(Array.isArray(rh.unlockedCosmetics)
                  ? rh.unlockedCosmetics.filter((id): id is string => typeof id === 'string' && HERO_COSMETICS[cls].some((c) => c.id === id))
                  : []),
              ]),
            ),
            equippedCosmetic:
              typeof rh.equippedCosmetic === 'string' && HERO_COSMETICS[cls].some((c) => c.id === rh.equippedCosmetic)
                ? rh.equippedCosmetic
                : 'default',
            equippedTrait: rh.equippedTrait,
            viralStrain: rh.viralStrain ?? 'standard',
            baseJob: rh.baseJob ?? null,
          };
        }
      }

      // Migrate legacy saves or ensure milestone Heroes stay unlocked based on cleared strongholds / legacy roster
      const legacyRoster = parsed.roster as Partial<HordeCounts> | undefined;
      if (clearedEscape || clearedOakridge || (legacyRoster?.normie ?? 0) > 0) heroes.normie.unlocked = true;
      if (clearedOakridge || (legacyRoster?.crawler ?? 0) > 0) heroes.crawler.unlocked = true;
      if (clearedMillbrook || (legacyRoster?.skittish ?? 0) > 0) heroes.skittish.unlocked = true;
      if (clearedPinecrest || (legacyRoster?.brute ?? 0) > 0) heroes.brute.unlocked = true;
      if (clearedSubstation || (legacyRoster?.kamikaze ?? 0) > 0) heroes.kamikaze.unlocked = true;

      const selectedHeroes = Array.isArray(parsed.selectedHeroes)
        ? parsed.selectedHeroes
            .filter((id): id is ZombieClass => ZOMBIE_CLASS_ORDER.includes(id as ZombieClass) && heroes[id as ZombieClass].unlocked)
            .slice(0, MAX_HERO_DEPLOY_SOLO)
        : ZOMBIE_CLASS_ORDER.filter((cls) => heroes[cls].unlocked).slice(0, MAX_HERO_DEPLOY_SOLO);

      return {
        version: SAVE_VERSION,
        introSeen: Boolean(parsed.introSeen),
        supplies:
          typeof parsed.supplies === 'number' && Number.isFinite(parsed.supplies)
            ? Math.max(0, Math.floor(parsed.supplies))
            : fallback.supplies,
        mutagen:
          typeof parsed.mutagen === 'number' && Number.isFinite(parsed.mutagen)
            ? Math.max(0, Math.floor(parsed.mutagen))
            : fallback.mutagen,
        bioFeed:
          typeof parsed.bioFeed === 'number' && Number.isFinite(parsed.bioFeed)
            ? Math.max(0, Math.floor(parsed.bioFeed))
            : fallback.bioFeed,
        c4Stock:
          typeof parsed.c4Stock === 'number' && Number.isFinite(parsed.c4Stock)
            ? Math.max(0, Math.floor(parsed.c4Stock))
            : fallback.c4Stock,
        roster: deriveRosterFromHeroes(heroes),
        heroes,
        selectedHeroes,
        upgrades: Array.isArray(parsed.upgrades) ? [...parsed.upgrades] : [],
        unlockedWeapons,
        equippedWeapon,
        unlockedFeatures: mergedFeatures,
        records,
        adaptation: mergedAdaptation,
        settings: {
          ...fallback.settings,
          ...(parsed.settings ?? {}),
          hudLayout: cloneHudLayout(parsed.settings?.hudLayout),
        },
        lastRadioTicker:
          typeof parsed.lastRadioTicker === 'string' && parsed.lastRadioTicker.length > 0
            ? parsed.lastRadioTicker
            : fallback.lastRadioTicker,
        discoveredHeroes: Array.isArray(parsed.discoveredHeroes)
          ? parsed.discoveredHeroes.filter((id): id is ZombieClass => ZOMBIE_CLASS_ORDER.includes(id as ZombieClass))
          : [],
        worldMapNodeId:
          typeof parsed.worldMapNodeId === 'string' && parsed.worldMapNodeId.length > 0 && parsed.worldMapNodeId !== 'the_pit'
            ? parsed.worldMapNodeId
            : 'haven_base',
        activeConvoyLevelId:
          typeof parsed.activeConvoyLevelId === 'string' && parsed.activeConvoyLevelId.length > 0
            ? parsed.activeConvoyLevelId
            : 'hunt_overpass',
        weaponMods: { ...DEFAULT_WEAPON_MODS, ...(parsed.weaponMods ?? {}) },
        unlockedWeaponMods: Array.from(
          new Set(['std_optic', 'std_barrel', 'std_payload', ...(Array.isArray(parsed.unlockedWeaponMods) ? parsed.unlockedWeaponMods : [])])
        ) as WeaponModId[],
        perks: Array.isArray(parsed.perks) ? [...new Set(parsed.perks)] : [],
        capturedTraits: Array.isArray(parsed.capturedTraits) ? [...new Set(parsed.capturedTraits)] : [],
        unlockedStrains: Array.from(
          new Set(['standard', ...(Array.isArray(parsed.unlockedStrains) ? parsed.unlockedStrains : [])])
        ) as ViralStrainId[],
        factionAlignment:
          parsed.factionAlignment === 'elena_alliance' || parsed.factionAlignment === 'apex_dominion'
            ? parsed.factionAlignment
            : 'neutral',
        mastery: {
          predator: typeof parsed.mastery?.predator === 'number' ? Math.max(0, Math.floor(parsed.mastery.predator)) : 0,
          marksman: typeof parsed.mastery?.marksman === 'number' ? Math.max(0, Math.floor(parsed.mastery.marksman)) : 0,
          packAlpha: typeof parsed.mastery?.packAlpha === 'number' ? Math.max(0, Math.floor(parsed.mastery.packAlpha)) : 0,
        },
        discoveredLogs: Array.isArray(parsed.discoveredLogs) ? [...new Set(parsed.discoveredLogs)] : [],
        selectedWeather: parsed.selectedWeather ?? null,
        activeModifiers: Array.isArray(parsed.activeModifiers) ? [...new Set(parsed.activeModifiers)] : [],
        activeRadiantEvent:
          parsed.activeRadiantEvent && RADIANT_EVENT_POOL.includes(parsed.activeRadiantEvent)
            ? parsed.activeRadiantEvent
            : 'specimen_convoy',
      };
    } catch {
      return fallback;
    }
  }

  private persist(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Ignore storage quota or private-mode errors gracefully.
    }
  }

  private notify(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  getState(): SaveState {
    return cloneState(this.state);
  }

  subscribe(listener: (state: SaveState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  markIntroSeen(): void {
    if (this.state.introSeen) return;
    this.state.introSeen = true;
    this.persist();
    this.notify();
  }

  consumeC4(): boolean {
    if (this.state.c4Stock < 1) return false;
    this.state.c4Stock -= 1;
    this.persist();
    this.notify();
    return true;
  }

  addC4(n: number): void {
    const delta = Math.max(0, Math.floor(n));
    if (delta === 0) return;
    this.state.c4Stock = Math.min(9, this.state.c4Stock + delta);
    this.persist();
    this.notify();
  }

  addSupplies(delta: number): void {
    this.state.supplies = Math.max(0, this.state.supplies + Math.floor(delta));
    this.persist();
    this.notify();
  }

  addMutagen(delta: number): void {
    this.state.mutagen = Math.max(0, this.state.mutagen + Math.floor(delta));
    this.persist();
    this.notify();
  }

  addBioFeed(delta: number): void {
    this.state.bioFeed = Math.max(0, this.state.bioFeed + Math.floor(delta));
    this.persist();
    this.notify();
  }

  unlockWeapon(weapon: WeaponId): void {
    if (!this.state.unlockedWeapons.includes(weapon)) {
      this.state.unlockedWeapons.push(weapon);
    }
    this.state.equippedWeapon = weapon;
    this.state.unlockedFeatures.firearms = true;
    this.persist();
    this.notify();
  }

  resetCampaign(): void {
    const preservedSettings = { ...this.state.settings };
    this.state = createInitialState();
    this.state.settings = preservedSettings;
    this.persist();
    this.notify();
  }

  updateSettings(patch: Partial<GameSettings>): void {
    this.state.settings = {
      ...this.state.settings,
      ...patch,
    };
    this.persist();
    this.notify();
  }

  getTotalRosterCount(roster?: HordeCounts): number {
    const target = roster ?? this.state.roster;
    let total = 0;
    for (const cls of ZOMBIE_CLASS_ORDER) {
      total += Math.max(0, Math.floor(target[cls] || 0));
    }
    return total;
  }

  getUnlockedHeroes(): HeroZombieState[] {
    return ZOMBIE_CLASS_ORDER.map((id) => this.state.heroes[id]).filter((h) => h.unlocked);
  }

  getRosterUpkeep(roster?: HordeCounts): number {
    const target = roster ?? this.state.roster;
    let upkeep = 0;
    for (const cls of ZOMBIE_CLASS_ORDER) {
      upkeep += Math.max(0, Math.floor(target[cls] || 0)) * ZOMBIE_CLASSES[cls].upkeep;
    }
    return upkeep;
  }

  getPlayerRank(state?: SaveState): number {
    const s = state ?? this.state;
    const clearedCount = Object.values(s.records).filter((r) => r?.cleared).length;
    if (clearedCount === 0) return 0;
    return Math.min(6, clearedCount + Math.floor(s.upgrades.length / 2));
  }

  isStrongholdUnlocked(levelId: string): boolean {
    const level = getLevelById(levelId);
    if (!level) return false;

    if (level.isStragglerHunt) {
      if (level.region === 1) {
        return Boolean(this.state.records['r1_s1_oakridge']?.cleared);
      }
      return Boolean(this.state.records['r1_s3_pinecrest_hoa']?.cleared);
    }

    if (level.order <= 0) return true;
    const prevLevel = CAMPAIGN_LEVELS.find((lvl) => lvl.order === level.order - 1);
    if (!prevLevel) return true;
    return Boolean(this.state.records[prevLevel.id]?.cleared);
  }

  /** Toggle a Hero in/out of the strict 2-slot solo deployment tray. */
  toggleSelectedHero(heroId: ZombieClass): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero?.unlocked) return false;
    const idx = this.state.selectedHeroes.indexOf(heroId);
    if (idx >= 0) {
      this.state.selectedHeroes.splice(idx, 1);
    } else {
      if (this.state.selectedHeroes.length >= MAX_HERO_DEPLOY_SOLO) {
        this.state.selectedHeroes.shift();
      }
      this.state.selectedHeroes.push(heroId);
    }
    this.persist();
    this.notify();
    return true;
  }

  setSelectedHeroes(ids: ZombieClass[]): void {
    const unique = Array.from(new Set(ids)).filter((id) => this.state.heroes[id]?.unlocked);
    this.state.selectedHeroes = unique.slice(0, MAX_HERO_DEPLOY_SOLO);
    this.persist();
    this.notify();
  }

  /** Feed a Hero Zombie at Haven Lair using harvested Fresh Meat (-1 Bio-Feed → +35 Hunger). */
  feedHero(heroId: ZombieClass): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero || !hero.unlocked || hero.hunger >= 100) return false;
    if (this.state.bioFeed < 1) return false;
    this.state.bioFeed -= 1;
    hero.hunger = Math.min(100, hero.hunger + 35);
    this.persist();
    this.notify();
    return true;
  }

  /** Tyrant option: deliberately withhold rations (-35 Hunger) to push a Ravenous Hero into berserk state! */
  starveHero(heroId: ZombieClass): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero || !hero.unlocked || hero.hunger <= 10) return false;
    hero.hunger = Math.max(0, hero.hunger - 35);
    this.persist();
    this.notify();
    return true;
  }

  /** Upgrade an individual Hero Zombie from Lv 1 → 2 → 3 using Supplies & Mutagen. */
  upgradeHero(heroId: ZombieClass): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero || !hero.unlocked || hero.level >= 3) return false;
    const spec = ZOMBIE_CLASSES[heroId];
    const tierIdx = hero.level === 1 ? 0 : 1;
    const supCost = spec.upgradeCostSupplies[tierIdx];
    const mutCost = spec.upgradeCostMutagen[tierIdx];
    if (this.state.supplies < supCost || this.state.mutagen < mutCost) return false;
    this.state.supplies -= supCost;
    this.state.mutagen -= mutCost;
    hero.level = (hero.level + 1) as 2 | 3;
    this.persist();
    this.notify();
    return true;
  }

  /** Unlock the Tyrant "RAVENOUS" mutation on a Hero so starving makes them faster & deadlier! */
  unlockHeroRavenous(heroId: ZombieClass): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero || !hero.unlocked || hero.ravenousUnlocked) return false;
    const spec = ZOMBIE_CLASSES[heroId];
    if (this.state.mutagen < spec.ravenousMutagenCost) return false;
    this.state.mutagen -= spec.ravenousMutagenCost;
    hero.ravenousUnlocked = true;
    this.persist();
    this.notify();
    return true;
  }

  /** Buy a node on a Hero's branching skill tree (needs all prerequisites owned). */
  unlockHeroSkill(heroId: ZombieClass, nodeId: string): boolean {
    const hero = this.state.heroes[heroId];
    const node = HERO_SKILL_TREES[heroId]?.find((n) => n.id === nodeId);
    if (!hero || !hero.unlocked || !node || hero.unlockedSkills.includes(nodeId)) return false;
    if (!node.requires.every((r) => hero.unlockedSkills.includes(r))) return false;
    if (this.state.supplies < node.supplyCost || this.state.mutagen < node.mutagenCost) return false;
    this.state.supplies -= node.supplyCost;
    this.state.mutagen -= node.mutagenCost;
    hero.unlockedSkills.push(nodeId);
    this.persist();
    this.notify();
    return true;
  }

  /** Buy (first time) or equip an owned cosmetic skin for a Hero. */
  buyOrEquipCosmetic(heroId: ZombieClass, cosmeticId: string): boolean {
    const hero = this.state.heroes[heroId];
    const spec = HERO_COSMETICS[heroId]?.find((c) => c.id === cosmeticId);
    if (!hero || !hero.unlocked || !spec) return false;
    if (!hero.unlockedCosmetics.includes(cosmeticId)) {
      if (this.state.supplies < spec.supplyCost) return false;
      this.state.supplies -= spec.supplyCost;
      hero.unlockedCosmetics.push(cosmeticId);
    }
    hero.equippedCosmetic = cosmeticId;
    this.persist();
    this.notify();
    return true;
  }

  /** Mark a Hero as discovered in the open valley (shows on world map / unlocks join). */
  markHeroDiscovered(heroId: ZombieClass): void {
    const list = (this.state.discoveredHeroes ??= []);
    if (!list.includes(heroId)) list.push(heroId);
    this.persist();
    this.notify();
  }

  /** Persist custom mobile HUD button layout (Options > Move the buttons). */
  updateHudLayout(layout: HudLayout): void {
    this.state.settings = {
      ...this.state.settings,
      hudLayout: cloneHudLayout(layout),
    };
    this.persist();
    this.notify();
  }

  /** Restore exact default mobile two-thumb HUD button layout. */
  resetHudLayout(): void {
    this.state.settings = {
      ...this.state.settings,
      hudLayout: cloneHudLayout(DEFAULT_HUD_LAYOUT),
    };
    this.persist();
    this.notify();
  }

  /** Set Cole's active location node on the Haven Valley Route World Map. */
  setWorldMapNodeId(nodeId: string): void {
    this.state.worldMapNodeId = nodeId;
    this.persist();
    this.notify();
  }

  /** Award Pokémon-style Battle XP to a Hero Zombie; levels up automatically (Lv 1..5). */
  awardHeroXp(heroId: ZombieClass, xpGain: number): { leveledUp: boolean; newLevel: number } {
    const hero = this.state.heroes[heroId];
    if (!hero || !hero.unlocked || xpGain <= 0) {
      return { leveledUp: false, newLevel: hero?.level ?? 1 };
    }
    const prevLevel = hero.level;
    hero.xp = Math.max(HERO_XP_THRESHOLDS[hero.level], hero.xp ?? 0) + Math.floor(xpGain);
    const computed = getHeroLevelFromXp(hero.xp);
    if (computed > hero.level) {
      hero.level = computed;
    }
    this.persist();
    this.notify();
    return { leveledUp: hero.level > prevLevel, newLevel: hero.level };
  }

  /** Rotate the active Roaming Patrol Convoy encounter across Haven Valley roads. */
  rotateActiveConvoy(): void {
    const convoys = ['hunt_overpass', 'hunt_gas_station', 'hunt_canal'];
    const cur = this.state.activeConvoyLevelId ?? convoys[0];
    const idx = convoys.indexOf(cur);
    this.state.activeConvoyLevelId = convoys[(idx + 1) % convoys.length];
    this.persist();
    this.notify();
  }

  /** Unlock a Hero directly (valley rescue). Returns true if newly unlocked. */
  rescueHero(heroId: ZombieClass): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero) return false;
    this.markHeroDiscovered(heroId);
    if (hero.unlocked) return false;
    hero.unlocked = true;
    if (this.state.selectedHeroes.length < MAX_HERO_DEPLOY_SOLO && !this.state.selectedHeroes.includes(heroId)) {
      this.state.selectedHeroes.push(heroId);
    }
    this.state.roster = deriveRosterFromHeroes(this.state.heroes);
    this.persist();
    this.notify();
    return true;
  }

  /** Rename a Hero Zombie's callsign for personal attachment. */
  renameHero(heroId: ZombieClass, callsign: string): boolean {
    const hero = this.state.heroes[heroId];
    if (!hero || !hero.unlocked) return false;
    const clean = callsign.trim().toUpperCase().slice(0, 12);
    if (!clean) return false;
    hero.callsign = clean;
    this.persist();
    this.notify();
    return true;
  }

  /** Legacy shim kept for compatibility: evolves/unlocks a hero class with Mutagen. */
  evolveNormie(targetClass: ZombieClass): boolean {
    const hero = this.state.heroes[targetClass];
    const spec = ZOMBIE_CLASSES[targetClass];
    if (!hero || !spec) return false;
    if (hero.unlocked) return this.upgradeHero(targetClass);
    if (this.state.mutagen < spec.evolveMutagenCost) return false;
    this.state.mutagen -= spec.evolveMutagenCost;
    hero.unlocked = true;
    hero.hunger = 90;
    this.state.roster = deriveRosterFromHeroes(this.state.heroes);
    this.persist();
    this.notify();
    return true;
  }

  dismissZombie(_zClass: ZombieClass): boolean {
    // Heroes are permanent specialists in the 5-Hero Pack (toggle selection instead of dismissing).
    return false;
  }

  canBuyUpgrade(upgradeId: string): { ok: boolean; reason?: string } {
    const spec = ALPHA_UPGRADES.find((u) => u.id === upgradeId);
    if (!spec) return { ok: false, reason: 'Missing.' };
    if (this.state.upgrades.includes(upgradeId)) return { ok: false, reason: 'Owned.' };
    if (spec.requiresStrongholdId && !this.state.records[spec.requiresStrongholdId]?.cleared) {
      const reqLevel = getLevelById(spec.requiresStrongholdId);
      return {
        ok: false,
        reason: `Clear ${reqLevel ? reqLevel.shortName : spec.requiresStrongholdId}.`,
      };
    }
    if (this.state.supplies < spec.supplyCost) return { ok: false, reason: `Need ${spec.supplyCost} SUP.` };
    if (this.state.mutagen < spec.mutagenCost) return { ok: false, reason: `Need ${spec.mutagenCost} MUT.` };
    return { ok: true };
  }

  buyUpgrade(upgradeId: string): boolean {
    const check = this.canBuyUpgrade(upgradeId);
    if (!check.ok) return false;
    const spec = ALPHA_UPGRADES.find((u) => u.id === upgradeId);
    if (!spec) return false;

    this.state.supplies -= spec.supplyCost;
    this.state.mutagen -= spec.mutagenCost;
    this.state.upgrades.push(spec.id);

    if (spec.id === 'c4_satchel') {
      this.state.c4Stock = Math.min(9, this.state.c4Stock + 2);
    }

    if (spec.unlocksWeapon) {
      if (!this.state.unlockedWeapons.includes(spec.unlocksWeapon)) {
        this.state.unlockedWeapons.push(spec.unlocksWeapon);
      }
      this.state.equippedWeapon = spec.unlocksWeapon;
    }

    this.persist();
    this.notify();
    return true;
  }

  equipWeapon(weapon: WeaponId): void {
    if (!this.state.unlockedWeapons.includes(weapon)) return;
    this.state.equippedWeapon = weapon;
    this.persist();
    this.notify();
  }

  applyRaidResult(params: ApplyRaidResultParams): RaidSummary {
    const {
      level,
      victory,
      retreated,
      durationSec,
      humansBitten,
      humansShot,
      crawlersCreatedFromBlast,
      spottedDuringScout,
      nemesisBitten,
      nemesisEscaped,
    } = params;

    const deployed = cloneHorde(params.deployed);
    const surviving = cloneHorde(params.surviving);
    const bonusSuppliesLooted = Math.max(0, Math.floor(params.bonusSuppliesLooted ?? 0));
    const civiliansTurned = Math.max(0, Math.floor(params.civiliansTurned ?? 0));
    const alarmTriggered = Boolean(params.alarmTriggered);

    const deployedTotal = this.getTotalRosterCount(deployed);
    const survivingTotal = this.getTotalRosterCount(surviving);
    const soloRun = deployedTotal === 0;
    const zombiesLost = Math.max(0, deployedTotal - survivingTotal);

    const bonusComboXp = Math.max(0, Math.floor(params.bonusComboXp ?? 0));
    const isConvoyRaid = Boolean(this.state.activeConvoyLevelId && level.id === this.state.activeConvoyLevelId);

    // Biting humans feeds your deployed Heroes AND banks Fresh Meat (bioFeed) for Haven Lair!
    const bioFeedGained = Math.max(0, Math.floor(humansBitten)) + (victory && isConvoyRaid ? 2 : 0);
    this.state.bioFeed = Math.min(25, this.state.bioFeed + bioFeedGained);

    // Auto-recover all unlocked Heroes back to well-fed at Haven Lair (removes menu feeding chore!)
    // while still awarding Raid XP & kill stats to deployed Heroes!
    for (const cls of ZOMBIE_CLASS_ORDER) {
      const hero = this.state.heroes[cls];
      if (!hero.unlocked) continue;
      hero.hunger = 100;
      if (deployed[cls] > 0) {
        const hKills = Math.max(0, Math.floor(params.heroKills?.[cls] ?? 0));
        if (victory) hero.raidsCompleted += 1;
        hero.kills += hKills;
        const convoyXp = victory && isConvoyRaid ? 35 : 0;
        const raidXp = (victory ? 45 : 15) + hKills * 18 + (surviving[cls] > 0 ? 15 : 0) + bonusComboXp + convoyXp;
        hero.xp = Math.max(HERO_XP_THRESHOLDS[hero.level], hero.xp ?? 0) + raidXp;
        const nextLv = getHeroLevelFromXp(hero.xp);
        if (nextLv > hero.level) hero.level = nextLv;
      }
    }

    const baseJobs = getBaseJobBonuses(this.state.heroes, Object.entries(deployed).filter(([, c]) => c > 0).map(([k]) => k as ZombieClass));
    const baseJobSupplies = victory ? baseJobs.bonusSupplies : 0;
    const baseJobMutagen = victory ? baseJobs.bonusMutagen : 0;

    const modBonusMult = (this.state.activeModifiers ?? []).reduce((sum, id) => {
      const spec = OUTPOST_MODIFIERS.find((m) => m.id === id);
      return sum + (spec?.rewardMult ?? 0);
    }, 0);

    const existingRecord = this.state.records[level.id];
    const wasClearedBefore = Boolean(existingRecord?.cleared);

    let suppliesEarned = 0;
    let mutagenEarned = 0;

    if (victory) {
      const replayScale = !level.isStragglerHunt && wasClearedBefore ? 0.5 : 1;
      const baseSupplies = Math.round(level.rewardSupplies * replayScale);
      const convoySup = isConvoyRaid ? 20 : 0;
      const rawSup = (soloRun ? Math.round(baseSupplies * 1.25) : baseSupplies) + bonusSuppliesLooted + convoySup;
      suppliesEarned = Math.round(rawSup * (1 + modBonusMult)) + baseJobSupplies;
      const rawMut = Math.round(level.rewardMutagen * replayScale) + Math.min(18, humansBitten * 3) + (isConvoyRaid ? 6 : 0);
      mutagenEarned = Math.round(rawMut * (1 + modBonusMult)) + baseJobMutagen;
    } else if (retreated) {
      suppliesEarned = Math.min(20, humansBitten * 4 + humansShot * 2) + bonusSuppliesLooted;
      mutagenEarned = Math.min(12, humansBitten * 3);
    }

    const nextSupplies = this.state.supplies + suppliesEarned;
    const nextMutagen = this.state.mutagen + mutagenEarned;

    // Capture Named Rare Trait & Lore Log
    let capturedTrait: HeroTraitId | undefined;
    if (params.capturedTrait) {
      const list = this.state.capturedTraits ?? [];
      if (!list.includes(params.capturedTrait)) {
        this.state.capturedTraits = [...list, params.capturedTrait];
        capturedTrait = params.capturedTrait;
      }
    }
    let discoveredLogTitle: string | undefined;
    if (params.discoveredLogId) {
      const logs = this.state.discoveredLogs ?? [];
      if (!logs.includes(params.discoveredLogId)) {
        this.state.discoveredLogs = [...logs, params.discoveredLogId];
        discoveredLogTitle = getLoreLogById(params.discoveredLogId)?.title;
      }
    }

    // Apply Skyrim-style "use-it-to-level-it" Mastery XP
    const masteryDelta: MasteryTracks = {
      predator: Math.max(0, Math.floor(params.masteryDelta?.predator ?? humansBitten * 14 + (!alarmTriggered && victory ? 25 : 0))),
      marksman: Math.max(0, Math.floor(params.masteryDelta?.marksman ?? humansShot * 16)),
      packAlpha: Math.max(0, Math.floor(params.masteryDelta?.packAlpha ?? (deployedTotal > 0 ? 18 + Math.round(bonusComboXp * 0.5) : 0))),
    };
    const curM = this.state.mastery ?? { predator: 0, marksman: 0, packAlpha: 0 };
    this.state.mastery = {
      predator: curM.predator + masteryDelta.predator,
      marksman: curM.marksman + masteryDelta.marksman,
      packAlpha: curM.packAlpha + masteryDelta.packAlpha,
    };

    // Grade & Badges
    let grade: 'S' | 'A' | 'B' | 'C' = 'C';
    const badges: string[] = [];

    if (victory) {
      let score = 100;
      if (spottedDuringScout) score -= 12;
      if (alarmTriggered) score -= 18;
      score -= zombiesLost * 8;
      const parSec = level.isStragglerHunt ? 110 : 210;
      if (durationSec > parSec) score -= 10;
      if (soloRun) score += 20;
      if (!soloRun && zombiesLost === 0) score += 10;

      if (score >= 95) grade = 'S';
      else if (score >= 75) grade = 'A';
      else if (score >= 50) grade = 'B';
      else grade = 'C';

      if (soloRun) badges.push('SOLO GHOST');
      if (!soloRun && zombiesLost === 0) badges.push('ZERO LOSSES');
      if (!alarmTriggered) badges.push('NO ALARM');
      if (!spottedDuringScout) badges.push('UNSEEN');
      if (bioFeedGained >= 3) badges.push('PACK FED');
      if (ZOMBIE_CLASS_ORDER.some((c) => deployed[c] > 0 && getHeroMood(this.state.heroes[c]) === 'ravenous')) {
        badges.push('TYRANT RAVENOUS');
      }
      if (bonusSuppliesLooted > 0) badges.push('LOOTED');
      if (nemesisBitten) badges.push('NEMESIS TURNED');
      if (capturedTrait) badges.push('TRAIT CAPTURED');
      if (modBonusMult > 0) badges.push(`MASTER +${Math.round(modBonusMult * 100)}%`);
    } else if (retreated) {
      badges.push('RETREAT');
    }

    if (victory) {
      const prev = this.state.records[level.id];
      const prevRank = prev?.bestGrade ? GRADE_RANK[prev.bestGrade] : 0;
      const newRank = GRADE_RANK[grade];
      this.state.records[level.id] = {
        cleared: true,
        bestGrade: newRank >= prevRank ? grade : prev.bestGrade,
        soloCleared: Boolean(prev?.soloCleared || soloRun),
        zeroLossCleared: Boolean(prev?.zeroLossCleared || zombiesLost === 0),
        bestTimeSec:
          prev?.bestTimeSec != null
            ? Math.min(prev.bestTimeSec, Math.round(durationSec))
            : Math.round(durationSec),
      };
    }

    // Progressive Feature & 5-Hero Specialist Unlocks!
    let newlyUnlockedFeature: string | undefined;
    let newlyUnlockedWeapon: WeaponId | undefined;
    let unlockedHeroClass: ZombieClass | undefined;

    if (victory) {
      if (level.id === 'r0_escape_pen') {
        if (!this.state.unlockedFeatures.lairHub) {
          this.state.unlockedFeatures.bite = true;
          this.state.unlockedFeatures.lure = true;
          this.state.unlockedFeatures.lairHub = true;
          newlyUnlockedFeature = 'HAVEN LAIR, THROW STONE (LURE) & HERO: HOUND';
        }
        if (!this.state.heroes.normie.unlocked) {
          this.state.heroes.normie.unlocked = true;
          this.state.heroes.normie.hunger = 100;
          unlockedHeroClass = 'normie';
          if (this.state.selectedHeroes.length < MAX_HERO_DEPLOY_SOLO) {
            this.state.selectedHeroes.push('normie');
          }
        }
      } else if (level.id === 'r1_s1_oakridge') {
        if (!this.state.unlockedFeatures.blueprintDrops) {
          this.state.unlockedFeatures.scan = true;
          this.state.unlockedFeatures.radar = true;
          this.state.unlockedFeatures.blueprintDrops = true;
          newlyUnlockedFeature = 'SCAN, RADAR, 2-HERO DROPS & HERO: VENT (CRAWLER)';
        }
        if (!this.state.heroes.crawler.unlocked) {
          this.state.heroes.crawler.unlocked = true;
          this.state.heroes.crawler.hunger = 100;
          unlockedHeroClass = 'crawler';
          if (this.state.selectedHeroes.length < MAX_HERO_DEPLOY_SOLO) {
            this.state.selectedHeroes.push('crawler');
          }
        }
      } else if (level.id === 'r1_s2_strip_mall') {
        if (!this.state.unlockedFeatures.mutagenBench) {
          this.state.unlockedFeatures.mutagenBench = true;
          this.state.unlockedFeatures.explosives = true;
          this.state.c4Stock = Math.max(this.state.c4Stock, 2);
          newlyUnlockedFeature = 'HERO LAB, C4 & HERO: TWITCH (SABOTEUR)';
        }
        if (!this.state.heroes.skittish.unlocked) {
          this.state.heroes.skittish.unlocked = true;
          this.state.heroes.skittish.hunger = 100;
          unlockedHeroClass = 'skittish';
        }
      } else if (level.id === 'r1_s3_pinecrest_hoa') {
        if (!this.state.unlockedFeatures.firearms) {
          this.state.unlockedFeatures.firearms = true;
          if (!this.state.unlockedWeapons.includes('pistol')) {
            this.state.unlockedWeapons.push('pistol');
            this.state.equippedWeapon = 'pistol';
            newlyUnlockedWeapon = 'pistol';
          }
          newlyUnlockedFeature = 'SUPPRESSED .22 PISTOL & HERO: BRUCE (BREACHER)';
        }
        if (!this.state.heroes.brute.unlocked) {
          this.state.heroes.brute.unlocked = true;
          this.state.heroes.brute.hunger = 100;
          unlockedHeroClass = 'brute';
        }
      } else if (level.id === 'r2_s4_substation') {
        if (!this.state.heroes.kamikaze.unlocked) {
          this.state.heroes.kamikaze.unlocked = true;
          this.state.heroes.kamikaze.hunger = 100;
          unlockedHeroClass = 'kamikaze';
        }
        if (!wasClearedBefore) {
          newlyUnlockedFeature = 'TRENCH SHOTGUN & HERO: BOOMER (KAMIKAZE)';
        }
      }
    }

    // Adaptation updates
    for (const cls of ZOMBIE_CLASS_ORDER) {
      this.state.adaptation.classDeployCounts[cls] += deployed[cls];
    }
    if (victory && soloRun) {
      this.state.adaptation.soloClears += 1;
    }

    if (level.nemesisId === 'dale') {
      if (nemesisBitten) this.state.adaptation.daleStatus = 'bitten';
      else if ((nemesisEscaped || victory) && this.state.adaptation.daleStatus !== 'bitten') {
        this.state.adaptation.daleStatus = 'escaped';
      }
    } else if (level.nemesisId === 'mara') {
      if (nemesisBitten || victory) this.state.adaptation.maraStatus = 'bitten';
      else if (this.state.adaptation.maraStatus === 'unmet') this.state.adaptation.maraStatus = 'active';
    }

    if (
      victory &&
      (level.id === 'r1_s1_oakridge' || level.id === 'r1_s2_strip_mall' || level.id === 'r1_s3_pinecrest_hoa') &&
      this.state.adaptation.maraStatus === 'unmet'
    ) {
      this.state.adaptation.maraStatus = 'active';
    }

    this.state.adaptation.activeCounters = computeActiveCounters(this.state.adaptation);

    if (victory && !wasClearedBefore && !newlyUnlockedWeapon) {
      const unlockedSpec = ALPHA_UPGRADES.find(
        (u) => u.requiresStrongholdId === level.id && u.unlocksWeapon
      );
      if (unlockedSpec?.unlocksWeapon) {
        newlyUnlockedWeapon = unlockedSpec.unlocksWeapon;
      }
    }

    if (victory && this.state.unlockedFeatures.explosives) {
      const minC4 = this.state.upgrades.includes('c4_satchel') ? 3 : 1;
      if (this.state.c4Stock < minC4) {
        this.state.c4Stock = minC4;
      }
    }

    let alphaDebrief: string;
    if (victory) {
      alphaDebrief = soloRun ? SOLO_DEBRIEF_LINE : pickRandom(ALPHA_DEBRIEF_LINES[grade]);
    } else if (retreated) {
      alphaDebrief = pickRandom(RETREAT_DEBRIEF_LINES);
    } else {
      alphaDebrief = pickRandom(DEFEAT_DEBRIEF_LINES);
    }

    const radioHeadline = victory
      ? level.radioAftermath
      : `${level.shortName.toUpperCase()}: Perimeter contact repelled. Alarms tightened.`;

    if (victory || level.isStragglerHunt) {
      this.rotateActiveConvoy();
      const idx = RADIANT_EVENT_POOL.indexOf(this.state.activeRadiantEvent ?? 'specimen_convoy');
      this.state.activeRadiantEvent = RADIANT_EVENT_POOL[(idx + 1) % RADIANT_EVENT_POOL.length];
    }

    this.state.roster = deriveRosterFromHeroes(this.state.heroes);
    this.state.supplies = nextSupplies;
    this.state.mutagen = nextMutagen;
    this.state.lastRadioTicker = radioHeadline;
    this.persist();
    this.notify();

    return {
      levelId: level.id,
      levelName: level.name,
      victory,
      retreated,
      soloRun,
      durationSec: Math.round(durationSec),
      humansBitten,
      civiliansTurned,
      humansShot,
      crawlersCreatedFromBlast: Math.max(0, Math.floor(crawlersCreatedFromBlast)),
      zombiesLost,
      survivingSquad: surviving,
      gainedNormies: 0,
      gainedCrawlers: 0,
      bioFeedGained,
      unlockedHeroClass,
      bonusSuppliesLooted,
      spottedDuringScout,
      alarmTriggered,
      suppliesEarned,
      mutagenEarned,
      upkeepPaid: 0,
      unfedLost: 0,
      grade,
      badges,
      alphaDebrief,
      radioHeadline,
      victoryBeats: victory ? level.victoryBeats : undefined,
      newlyUnlockedFeature,
      newlyUnlockedWeapon,
      capturedTrait,
      discoveredLogTitle,
      baseJobSupplies,
      baseJobMutagen,
      masteryDelta,
      factionAlignment: this.state.factionAlignment ?? 'neutral',
    };
  }

  buyWeaponMod(modId: WeaponModId): boolean {
    const unlocked = this.state.unlockedWeaponMods ?? ['std_optic', 'std_barrel', 'std_payload'];
    const spec = WEAPON_MODS.find((m) => m.id === modId);
    if (!spec) return false;
    if (unlocked.includes(modId)) {
      this.equipWeaponMod(modId);
      return true;
    }
    if (this.state.supplies < spec.supplyCost || this.state.mutagen < spec.mutagenCost) return false;
    this.state.supplies -= spec.supplyCost;
    this.state.mutagen -= spec.mutagenCost;
    this.state.unlockedWeaponMods = [...unlocked, modId];
    this.state.weaponMods = { ...DEFAULT_WEAPON_MODS, ...(this.state.weaponMods ?? {}), [spec.slot]: modId };
    this.persist();
    this.notify();
    return true;
  }

  equipWeaponMod(modId: WeaponModId): boolean {
    const unlocked = this.state.unlockedWeaponMods ?? ['std_optic', 'std_barrel', 'std_payload'];
    const spec = WEAPON_MODS.find((m) => m.id === modId);
    if (!spec || !unlocked.includes(modId)) return false;
    this.state.weaponMods = { ...DEFAULT_WEAPON_MODS, ...(this.state.weaponMods ?? {}), [spec.slot]: modId };
    this.persist();
    this.notify();
    return true;
  }

  buyPerk(perkId: AlphaPerkId): boolean {
    const perks = this.state.perks ?? [];
    if (perks.includes(perkId)) return false;
    const spec = ALPHA_PERKS.find((p) => p.id === perkId);
    if (!spec) return false;
    if (this.state.supplies < spec.supplyCost || this.state.mutagen < spec.mutagenCost) return false;
    this.state.supplies -= spec.supplyCost;
    this.state.mutagen -= spec.mutagenCost;
    this.state.perks = [...perks, perkId];
    this.persist();
    this.notify();
    return true;
  }

  unlockStrain(strainId: ViralStrainId): boolean {
    const unlocked = this.state.unlockedStrains ?? ['standard'];
    if (unlocked.includes(strainId)) return true;
    const spec = VIRAL_STRAINS[strainId];
    if (!spec || this.state.mutagen < spec.mutagenCost) return false;
    this.state.mutagen -= spec.mutagenCost;
    this.state.unlockedStrains = [...unlocked, strainId];
    this.persist();
    this.notify();
    return true;
  }

  equipHeroStrain(zClass: ZombieClass, strainId: ViralStrainId): boolean {
    const hero = this.state.heroes[zClass];
    if (!hero?.unlocked) return false;
    const unlocked = this.state.unlockedStrains ?? ['standard'];
    if (!unlocked.includes(strainId)) {
      if (!this.unlockStrain(strainId)) return false;
    }
    hero.viralStrain = strainId;
    this.persist();
    this.notify();
    return true;
  }

  captureTrait(traitId: HeroTraitId): void {
    const list = this.state.capturedTraits ?? [];
    if (list.includes(traitId)) return;
    this.state.capturedTraits = [...list, traitId];
    this.persist();
    this.notify();
  }

  equipHeroTrait(zClass: ZombieClass, traitId: HeroTraitId | undefined): boolean {
    const hero = this.state.heroes[zClass];
    if (!hero?.unlocked) return false;
    if (traitId && !(this.state.capturedTraits ?? []).includes(traitId)) return false;
    hero.equippedTrait = traitId;
    this.persist();
    this.notify();
    return true;
  }

  assignBaseJob(zClass: ZombieClass, job: BaseJobStation | null): boolean {
    const hero = this.state.heroes[zClass];
    if (!hero?.unlocked) return false;
    // If another hero currently holds this station, clear it so stations stay unique
    if (job) {
      for (const cls of ZOMBIE_CLASS_ORDER) {
        if (cls !== zClass && this.state.heroes[cls].baseJob === job) {
          this.state.heroes[cls].baseJob = null;
        }
      }
    }
    hero.baseJob = job;
    this.persist();
    this.notify();
    return true;
  }

  setFactionAlignment(alignment: FactionAlignment): void {
    this.state.factionAlignment = alignment;
    this.persist();
    this.notify();
  }

  setSelectedWeather(weather: WeatherTimeId | null): void {
    this.state.selectedWeather = weather;
    this.persist();
    this.notify();
  }

  toggleOutpostModifier(modId: OutpostModifierId): void {
    const cur = this.state.activeModifiers ?? [];
    this.state.activeModifiers = cur.includes(modId) ? cur.filter((id) => id !== modId) : [...cur, modId];
    this.persist();
    this.notify();
  }

  discoverLoreLog(logId: string): boolean {
    const cur = this.state.discoveredLogs ?? [];
    if (cur.includes(logId)) return false;
    const spec = getLoreLogById(logId);
    this.state.discoveredLogs = [...cur, logId];
    if (spec) this.state.mutagen += spec.mutagenReward;
    this.persist();
    this.notify();
    return true;
  }

  addMasteryXp(delta: Partial<MasteryTracks>): void {
    const cur = this.state.mastery ?? { predator: 0, marksman: 0, packAlpha: 0 };
    this.state.mastery = {
      predator: cur.predator + Math.max(0, Math.floor(delta.predator ?? 0)),
      marksman: cur.marksman + Math.max(0, Math.floor(delta.marksman ?? 0)),
      packAlpha: cur.packAlpha + Math.max(0, Math.floor(delta.packAlpha ?? 0)),
    };
    this.persist();
    this.notify();
  }
}

export const saveStore = new SaveStore();
