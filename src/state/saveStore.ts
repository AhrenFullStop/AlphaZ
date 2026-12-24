import { ALPHA_UPGRADES, ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER } from '../data/classes';
import {
  ALPHA_DEBRIEF_LINES,
  DEFEAT_DEBRIEF_LINES,
  RETREAT_DEBRIEF_LINES,
  SOLO_DEBRIEF_LINE,
  pickRandom,
} from '../data/dialogue';
import { CAMPAIGN_LEVELS, getLevelById } from '../data/levels';
import type {
  AdaptationState,
  GameSettings,
  HordeCounts,
  LevelDef,
  RaidSummary,
  SaveState,
  StrongholdRecord,
  UnlockedFeatures,
  WeaponId,
  ZombieClass,
} from '../types';

const STORAGE_KEY = 'alpha_z_save_v3';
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
}

function createZeroHorde(): HordeCounts {
  return {
    normie: 0,
    crawler: 0,
    brute: 0,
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

function createInitialState(): SaveState {
  return {
    version: SAVE_VERSION,
    introSeen: false,
    supplies: 15,
    mutagen: 5,
    c4Stock: 0,
    roster: createZeroHorde(),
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
    },
    lastRadioTicker: 'PA BLOCK B: Specimen Zero is sedated and contained. Hold the north fence.',
  };
}

function cloneHorde(h: Partial<HordeCounts> | undefined): HordeCounts {
  return {
    normie: Math.max(0, Math.floor(h?.normie ?? 0)),
    crawler: Math.max(0, Math.floor(h?.crawler ?? 0)),
    brute: Math.max(0, Math.floor(h?.brute ?? 0)),
  };
}

function cloneState(state: SaveState): SaveState {
  const recordsCopy: Record<string, StrongholdRecord> = {};
  for (const [k, v] of Object.entries(state.records)) {
    recordsCopy[k] = { ...v };
  }
  return {
    version: state.version,
    introSeen: state.introSeen,
    supplies: state.supplies,
    mutagen: state.mutagen,
    c4Stock: state.c4Stock,
    roster: cloneHorde(state.roster),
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
    settings: { ...state.settings },
    lastRadioTicker: state.lastRadioTicker,
  };
}

function computeActiveCounters(adaptation: AdaptationState): string[] {
  const counters: string[] = [];
  if (adaptation.classDeployCounts.brute >= 3) {
    counters.push('Steel Braces');
  }
  if (adaptation.classDeployCounts.crawler >= 3) {
    counters.push('Vent Lights');
  }
  if (adaptation.classDeployCounts.normie >= 8) {
    counters.push('Extra Shotguns');
  }
  if (adaptation.soloClears >= 2) {
    counters.push('Double Patrols');
  }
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

      const rawFeatures: Partial<UnlockedFeatures> = parsed.unlockedFeatures ?? {};
      const clearedEscape = Boolean(parsed.records?.['r0_escape_pen']?.cleared);
      const clearedOakridge = Boolean(parsed.records?.['r1_s1_oakridge']?.cleared);
      const hasLegacyLair = Boolean(rawFeatures.lairHub || clearedEscape || clearedOakridge);

      const mergedFeatures: UnlockedFeatures = {
        ...createInitialUnlockedFeatures(),
        ...rawFeatures,
        bite: rawFeatures.bite ?? hasLegacyLair,
        lure: rawFeatures.lure ?? hasLegacyLair,
        scan: rawFeatures.scan ?? clearedOakridge,
        radar: rawFeatures.radar ?? clearedOakridge,
      };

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
        c4Stock:
          typeof parsed.c4Stock === 'number' && Number.isFinite(parsed.c4Stock)
            ? Math.max(0, Math.floor(parsed.c4Stock))
            : fallback.c4Stock,
        roster: parsed.roster ? cloneHorde(parsed.roster) : cloneHorde(fallback.roster),
        upgrades: Array.isArray(parsed.upgrades) ? [...parsed.upgrades] : [],
        unlockedWeapons,
        equippedWeapon,
        unlockedFeatures: mergedFeatures,
        records: parsed.records && typeof parsed.records === 'object' ? { ...parsed.records } : {},
        adaptation: mergedAdaptation,
        settings: {
          ...fallback.settings,
          ...(parsed.settings ?? {}),
        },
        lastRadioTicker:
          typeof parsed.lastRadioTicker === 'string' && parsed.lastRadioTicker.length > 0
            ? parsed.lastRadioTicker
            : fallback.lastRadioTicker,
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

  /**
   * Strictly sequential campaign unlocks so the Ops Map starts clean and uncluttered:
   * - Mission 0 (Block B Escape) is always unlocked.
   * - Region 1 Straggler Hunts unlock after clearing Mission 1 (Outpost Zero).
   * - Region 2 Straggler Hunt unlocks after clearing Mission 3 (Pinecrest).
   * - Campaign strongholds unlock strictly one-by-one as the previous node is cleared.
   */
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

  evolveNormie(targetClass: 'crawler' | 'brute'): boolean {
    const spec = ZOMBIE_CLASSES[targetClass];
    if (!spec) return false;
    if (this.state.roster.normie < 1) return false;
    if (this.state.mutagen < spec.evolveMutagenCost) return false;

    this.state.mutagen -= spec.evolveMutagenCost;
    this.state.roster.normie -= 1;
    this.state.roster[targetClass] += 1;
    this.persist();
    this.notify();
    return true;
  }

  dismissZombie(zClass: ZombieClass): boolean {
    if (this.state.roster[zClass] < 1) return false;
    this.state.roster[zClass] -= 1;
    this.persist();
    this.notify();
    return true;
  }

  canBuyUpgrade(upgradeId: string): { ok: boolean; reason?: string } {
    const spec = ALPHA_UPGRADES.find((u) => u.id === upgradeId);
    if (!spec) {
      return { ok: false, reason: 'Missing.' };
    }
    if (this.state.upgrades.includes(upgradeId)) {
      return { ok: false, reason: 'Owned.' };
    }
    if (spec.requiresStrongholdId && !this.state.records[spec.requiresStrongholdId]?.cleared) {
      const reqLevel = getLevelById(spec.requiresStrongholdId);
      return {
        ok: false,
        reason: `Clear ${reqLevel ? reqLevel.shortName : spec.requiresStrongholdId}.`,
      };
    }
    if (this.state.supplies < spec.supplyCost) {
      return { ok: false, reason: `Need ${spec.supplyCost} SUP.` };
    }
    if (this.state.mutagen < spec.mutagenCost) {
      return { ok: false, reason: `Need ${spec.mutagenCost} MUT.` };
    }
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

    const gainedCrawlers = Math.max(0, Math.floor(crawlersCreatedFromBlast));
    const gainedNormies = Math.max(0, Math.floor(humansBitten) - gainedCrawlers);

    const nextRoster = createZeroHorde();
    for (const cls of ZOMBIE_CLASS_ORDER) {
      const undeployed = Math.max(0, this.state.roster[cls] - deployed[cls]);
      nextRoster[cls] = undeployed + surviving[cls];
    }
    nextRoster.normie += gainedNormies;
    nextRoster.crawler += gainedCrawlers;

    const existingRecord = this.state.records[level.id];
    const wasClearedBefore = Boolean(existingRecord?.cleared);

    let suppliesEarned = 0;
    let mutagenEarned = 0;

    if (victory) {
      const replayScale = !level.isStragglerHunt && wasClearedBefore ? 0.5 : 1;
      const baseSupplies = Math.round(level.rewardSupplies * replayScale);
      suppliesEarned = (soloRun ? Math.round(baseSupplies * 1.25) : baseSupplies) + bonusSuppliesLooted;
      mutagenEarned = Math.round(level.rewardMutagen * replayScale);
    } else if (retreated) {
      suppliesEarned = Math.min(20, humansBitten * 4 + humansShot * 2) + bonusSuppliesLooted;
      mutagenEarned = Math.min(10, humansBitten * 2);
    }

    let nextSupplies = this.state.supplies + suppliesEarned;
    const nextMutagen = this.state.mutagen + mutagenEarned;

    // Horde Upkeep deduction: unfed Normies wander off if Supplies run dry
    let unfedLost = 0;
    let currentUpkeep = this.getRosterUpkeep(nextRoster);
    while (nextSupplies < currentUpkeep && nextRoster.normie > 0) {
      nextRoster.normie -= 1;
      unfedLost += 1;
      currentUpkeep = this.getRosterUpkeep(nextRoster);
    }

    const upkeepPaid = Math.min(nextSupplies, currentUpkeep);
    nextSupplies = Math.max(0, nextSupplies - upkeepPaid);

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
      if (gainedCrawlers > 0) badges.push('BLAST CRAWLER');
      if (bonusSuppliesLooted > 0) badges.push('LOOTED');
      if (nemesisBitten) badges.push('NEMESIS TURNED');
    } else if (retreated) {
      badges.push('RETREAT');
    }

    // Update stronghold record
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

    // Progressive Feature Unlocks — each mechanic earned gradually!
    let newlyUnlockedFeature: string | undefined;
    let newlyUnlockedWeapon: WeaponId | undefined;
    if (victory) {
      if (level.id === 'r0_escape_pen' && !this.state.unlockedFeatures.lairHub) {
        this.state.unlockedFeatures.bite = true;
        this.state.unlockedFeatures.lure = true;
        this.state.unlockedFeatures.lairHub = true;
        newlyUnlockedFeature = 'HAVEN LAIR & THROW STONE (LURE)';
      } else if (level.id === 'r1_s1_oakridge' && !this.state.unlockedFeatures.blueprintDrops) {
        this.state.unlockedFeatures.scan = true;
        this.state.unlockedFeatures.radar = true;
        this.state.unlockedFeatures.blueprintDrops = true;
        newlyUnlockedFeature = 'TACTICAL SCAN, RADAR & 360° HORDE DROPS';
      } else if (level.id === 'r1_s2_strip_mall' && !this.state.unlockedFeatures.mutagenBench) {
        this.state.unlockedFeatures.mutagenBench = true;
        this.state.unlockedFeatures.explosives = true;
        this.state.c4Stock = Math.max(this.state.c4Stock, 2);
        newlyUnlockedFeature = 'MUTAGEN EVOLUTIONS & C4 EXPLOSIVES';
      } else if (level.id === 'r1_s3_pinecrest_hoa' && !this.state.unlockedFeatures.firearms) {
        this.state.unlockedFeatures.firearms = true;
        if (!this.state.unlockedWeapons.includes('pistol')) {
          this.state.unlockedWeapons.push('pistol');
          this.state.equippedWeapon = 'pistol';
          newlyUnlockedWeapon = 'pistol';
        }
        newlyUnlockedFeature = 'SUPPRESSED .22 PISTOL & SECTOR 2';
      } else if (level.id === 'r2_s4_substation' && !wasClearedBefore) {
        newlyUnlockedFeature = 'TRENCH PUMP SHOTGUN BLUEPRINT';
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
      if (nemesisBitten) {
        this.state.adaptation.daleStatus = 'bitten';
      } else if ((nemesisEscaped || victory) && this.state.adaptation.daleStatus !== 'bitten') {
        this.state.adaptation.daleStatus = 'escaped';
      }
    } else if (level.nemesisId === 'mara') {
      if (nemesisBitten || victory) {
        this.state.adaptation.maraStatus = 'bitten';
      } else if (this.state.adaptation.maraStatus === 'unmet') {
        this.state.adaptation.maraStatus = 'active';
      }
    }

    if (
      victory &&
      (level.id === 'r1_s1_oakridge' || level.id === 'r1_s2_strip_mall' || level.id === 'r1_s3_pinecrest_hoa') &&
      this.state.adaptation.maraStatus === 'unmet'
    ) {
      this.state.adaptation.maraStatus = 'active';
    }

    this.state.adaptation.activeCounters = computeActiveCounters(this.state.adaptation);

    // Check newly unlocked firearm blueprint (if not already directly awarded above)
    if (victory && !wasClearedBefore && !newlyUnlockedWeapon) {
      const unlockedSpec = ALPHA_UPGRADES.find(
        (u) => u.requiresStrongholdId === level.id && u.unlocksWeapon
      );
      if (unlockedSpec?.unlocksWeapon) {
        newlyUnlockedWeapon = unlockedSpec.unlocksWeapon;
      }
    }

    // Only auto-restock C4 after victory once explosives are unlocked!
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

    this.state.roster = nextRoster;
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
      crawlersCreatedFromBlast: gainedCrawlers,
      zombiesLost,
      survivingSquad: surviving,
      gainedNormies,
      gainedCrawlers,
      bonusSuppliesLooted,
      spottedDuringScout,
      alarmTriggered,
      suppliesEarned,
      mutagenEarned,
      upkeepPaid,
      unfedLost,
      grade,
      badges,
      alphaDebrief,
      radioHeadline,
      victoryBeats: victory ? level.victoryBeats : undefined,
      newlyUnlockedFeature,
      newlyUnlockedWeapon,
    };
  }
}

export const saveStore = new SaveStore();
