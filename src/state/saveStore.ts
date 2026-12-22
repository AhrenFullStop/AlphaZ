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
  WeaponId,
  ZombieClass,
} from '../types';

const STORAGE_KEY = 'alpha_z_save_v1';
const SAVE_VERSION = 1;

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
  humansShot: number;
  crawlersCreatedFromBlast: number;
  spottedDuringScout: boolean;
  nemesisBitten?: boolean;
  nemesisEscaped?: boolean;
}

function createZeroHorde(): HordeCounts {
  return {
    shambler: 0,
    runner: 0,
    brute: 0,
    crawler: 0,
    screamer: 0,
  };
}

function createInitialState(): SaveState {
  return {
    version: SAVE_VERSION,
    supplies: 45,
    mutagen: 25,
    roster: {
      shambler: 3,
      runner: 1,
      brute: 1,
      crawler: 1,
      screamer: 1,
    },
    upgrades: [],
    unlockedWeapons: ['none'],
    equippedWeapon: 'none',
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
    lastRadioTicker:
      'OAKRIDGE WATCH NET: Curfew remains 20:00 sharp. Unapproved lawn ornaments and loiterers will be cited.',
  };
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

function cloneState(state: SaveState): SaveState {
  const recordsCopy: Record<string, StrongholdRecord> = {};
  for (const [k, v] of Object.entries(state.records)) {
    recordsCopy[k] = { ...v };
  }
  return {
    version: state.version,
    supplies: state.supplies,
    mutagen: state.mutagen,
    roster: cloneHorde(state.roster),
    upgrades: [...state.upgrades],
    unlockedWeapons: [...state.unlockedWeapons],
    equippedWeapon: state.equippedWeapon,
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
    counters.push('Anti-Brute Reinforced Braces');
  }
  if (adaptation.classDeployCounts.crawler >= 3) {
    counters.push('Vent Floodlights');
  }
  if (adaptation.classDeployCounts.screamer >= 3) {
    counters.push('Headset Ear-Pro');
  }
  if (adaptation.soloClears >= 2) {
    counters.push('Overlapping Watch Patrols');
  }
  if (adaptation.classDeployCounts.runner >= 4) {
    counters.push('Chokepoint Shotgun Teams');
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
      if (!parsed || typeof parsed !== 'object') return fallback;

      const unlockedWeapons: WeaponId[] = Array.isArray(parsed.unlockedWeapons)
        ? (Array.from(new Set(['none', ...parsed.unlockedWeapons])) as WeaponId[])
        : ['none'];

      const equippedWeapon: WeaponId =
        parsed.equippedWeapon && unlockedWeapons.includes(parsed.equippedWeapon)
          ? parsed.equippedWeapon
          : 'none';

      const mergedAdaptation: AdaptationState = {
        classDeployCounts: cloneHorde(parsed.adaptation?.classDeployCounts ?? createZeroHorde()),
        soloClears: typeof parsed.adaptation?.soloClears === 'number' ? parsed.adaptation.soloClears : 0,
        activeCounters: [],
        daleStatus: parsed.adaptation?.daleStatus ?? 'unmet',
        maraStatus: parsed.adaptation?.maraStatus ?? 'unmet',
      };
      mergedAdaptation.activeCounters = computeActiveCounters(mergedAdaptation);

      return {
        version: SAVE_VERSION,
        supplies: typeof parsed.supplies === 'number' && Number.isFinite(parsed.supplies) ? Math.max(0, Math.floor(parsed.supplies)) : fallback.supplies,
        mutagen: typeof parsed.mutagen === 'number' && Number.isFinite(parsed.mutagen) ? Math.max(0, Math.floor(parsed.mutagen)) : fallback.mutagen,
        roster: parsed.roster ? cloneHorde(parsed.roster) : cloneHorde(fallback.roster),
        upgrades: Array.isArray(parsed.upgrades) ? [...parsed.upgrades] : [],
        unlockedWeapons,
        equippedWeapon,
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
      // Ignore quota / private-browsing storage errors gracefully.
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

  isStrongholdUnlocked(levelId: string): boolean {
    const level = getLevelById(levelId);
    if (!level) return false;
    if (level.isStragglerHunt) return true;
    if (level.order <= 1) return true;

    const prevLevel = CAMPAIGN_LEVELS.find((lvl) => lvl.order === level.order - 1);
    if (!prevLevel) return true;
    return Boolean(this.state.records[prevLevel.id]?.cleared);
  }

  evolveShambler(targetClass: Exclude<ZombieClass, 'shambler'>): boolean {
    const spec = ZOMBIE_CLASSES[targetClass];
    if (!spec) return false;
    if (this.state.roster.shambler < 1) return false;
    if (this.state.mutagen < spec.evolveMutagenCost) return false;

    this.state.mutagen -= spec.evolveMutagenCost;
    this.state.roster.shambler -= 1;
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
      return { ok: false, reason: 'Upgrade not found.' };
    }
    if (this.state.upgrades.includes(upgradeId)) {
      return { ok: false, reason: 'Already installed.' };
    }
    if (spec.requiresStrongholdId && !this.state.records[spec.requiresStrongholdId]?.cleared) {
      const reqLevel = getLevelById(spec.requiresStrongholdId);
      return {
        ok: false,
        reason: `Clear ${reqLevel ? reqLevel.name : spec.requiresStrongholdId} first.`,
      };
    }
    if (this.state.supplies < spec.supplyCost) {
      return { ok: false, reason: `Needs ${spec.supplyCost} Supplies.` };
    }
    if (this.state.mutagen < spec.mutagenCost) {
      return { ok: false, reason: `Needs ${spec.mutagenCost} Mutagen.` };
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

    const deployedTotal = this.getTotalRosterCount(deployed);
    const survivingTotal = this.getTotalRosterCount(surviving);
    const soloRun = deployedTotal === 0;
    const zombiesLost = Math.max(0, deployedTotal - survivingTotal);

    const gainedCrawlers = Math.max(0, Math.floor(crawlersCreatedFromBlast));
    const gainedShamblers = Math.max(0, Math.floor(humansBitten) - gainedCrawlers);

    // Remaining un-deployed roster + surviving deployed + gained Shamblers + gained legless Crawlers
    const nextRoster = createZeroHorde();
    for (const cls of ZOMBIE_CLASS_ORDER) {
      const undeployed = Math.max(0, this.state.roster[cls] - deployed[cls]);
      nextRoster[cls] = undeployed + surviving[cls];
    }
    nextRoster.shambler += gainedShamblers;
    nextRoster.crawler += gainedCrawlers;

    // Rewards
    const existingRecord = this.state.records[level.id];
    const wasClearedBefore = Boolean(existingRecord?.cleared);

    let suppliesEarned = 0;
    let mutagenEarned = 0;

    if (victory) {
      const replayScale = !level.isStragglerHunt && wasClearedBefore ? 0.5 : 1;
      const baseSupplies = Math.round(level.rewardSupplies * replayScale);
      suppliesEarned = soloRun ? Math.round(baseSupplies * 1.25) : baseSupplies;
      mutagenEarned = Math.round(level.rewardMutagen * replayScale);
    } else if (retreated) {
      suppliesEarned = Math.min(20, humansBitten * 4 + humansShot * 2);
      mutagenEarned = Math.min(10, humansBitten * 2);
    }

    let nextSupplies = this.state.supplies + suppliesEarned;
    const nextMutagen = this.state.mutagen + mutagenEarned;

    // Horde Upkeep deduction: if Supplies would go below 0, excess unfed Shamblers wander off
    let unfedLost = 0;
    let currentUpkeep = this.getRosterUpkeep(nextRoster);
    while (nextSupplies < currentUpkeep && nextRoster.shambler > 0) {
      nextRoster.shambler -= 1;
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
      if (spottedDuringScout) score -= 15;
      score -= zombiesLost * 8;
      const parSec = level.isStragglerHunt ? 90 : 180;
      if (durationSec > parSec) score -= 10;
      if (soloRun) score += 20;
      if (!soloRun && zombiesLost === 0) score += 10;

      if (score >= 95) grade = 'S';
      else if (score >= 75) grade = 'A';
      else if (score >= 50) grade = 'B';
      else grade = 'C';

      if (soloRun) badges.push('SOLO GHOST');
      if (!soloRun && zombiesLost === 0) badges.push('ZERO LOSSES');
      if (!spottedDuringScout) badges.push('UNSEEN SCOUT');
      if (gainedCrawlers > 0) badges.push('BLAST RECRUITER');
      if (humansShot === 0 && humansBitten > 0) badges.push('PURE PREDATOR');
      if (nemesisBitten) badges.push('NEMESIS TURNED');
    } else if (retreated) {
      badges.push('TACTICAL RETREAT');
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
          prev?.bestTimeSec != null ? Math.min(prev.bestTimeSec, Math.round(durationSec)) : Math.round(durationSec),
      };
    }

    // Update AdaptationState (class deploy counts, solo clears, Dale/Mara status, active counters)
    for (const cls of ZOMBIE_CLASS_ORDER) {
      this.state.adaptation.classDeployCounts[cls] += deployed[cls];
    }
    if (victory && soloRun) {
      this.state.adaptation.soloClears += 1;
    }

    let nemesisOutcome: string | undefined;
    if (level.nemesisId === 'dale') {
      if (nemesisBitten) {
        this.state.adaptation.daleStatus = 'bitten';
        nemesisOutcome =
          'Dale Vance was bitten in the clubhouse courtyard. His clipboard remains at large.';
      } else if (nemesisEscaped || victory) {
        if (this.state.adaptation.daleStatus !== 'bitten') {
          this.state.adaptation.daleStatus = 'escaped';
        }
        nemesisOutcome =
          'Dale Vance reversed his watch truck through his own shrubbery and fled toward Civic HQ.';
      }
    } else if (level.nemesisId === 'mara') {
      if (nemesisBitten || victory) {
        this.state.adaptation.maraStatus = 'bitten';
        nemesisOutcome =
          'Lieutenant Mara Kess was turned at Civic Emergency HQ. Municipal containment has officially ended.';
      } else if (this.state.adaptation.maraStatus === 'unmet') {
        this.state.adaptation.maraStatus = 'active';
      }
    }

    if (
      victory &&
      (level.id === 'r1_s2_strip_mall' || level.id === 'r1_s3_pinecrest_hoa') &&
      this.state.adaptation.maraStatus === 'unmet'
    ) {
      this.state.adaptation.maraStatus = 'active';
    }

    this.state.adaptation.activeCounters = computeActiveCounters(this.state.adaptation);

    // Check newly unlocked firearm blueprint
    let newlyUnlockedWeapon: WeaponId | undefined;
    if (victory && !wasClearedBefore) {
      const unlockedSpec = ALPHA_UPGRADES.find(
        (u) => u.requiresStrongholdId === level.id && u.unlocksWeapon
      );
      if (unlockedSpec?.unlocksWeapon) {
        newlyUnlockedWeapon = unlockedSpec.unlocksWeapon;
      }
    }

    // Debrief & Radio Headline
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
      : `${level.name.toUpperCase()} WATCH: Perimeter contact repelled. Shift supervisors are revising patrol schedules.`;

    // Commit state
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
      humansShot,
      crawlersCreatedFromBlast: gainedCrawlers,
      zombiesLost,
      survivingSquad: surviving,
      gainedShamblers,
      gainedCrawlers,
      spottedDuringScout,
      suppliesEarned,
      mutagenEarned,
      upkeepPaid,
      unfedLost,
      grade,
      badges,
      alphaDebrief,
      radioHeadline,
      nemesisOutcome,
      newlyUnlockedWeapon,
    };
  }
}

export const saveStore = new SaveStore();
