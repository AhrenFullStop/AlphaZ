import type { SkyMood } from '../assets/AssetLoader';
import type { RenderStyleId } from '../render/StylizedPostFX';
import type { HeroClassId } from '../sim/CompanionAI';

export type CampaignZoneId =
  | 'escape_pen'
  | 'haven_road'
  | 'oakridge_mill'
  | 'strip_mall'
  | 'substation'
  | 'civic_hq';

export type SkillUnlockId = 'stone' | 'pistol' | 'instinct' | 'c4' | 'rifle' | 'tough_hide' | 'silent_step';

export interface CampaignZoneMeta {
  id: CampaignZoneId;
  order: number;
  name: string;
  subtitle: string;
  mood: SkyMood;
  supplyReward: number;
  rescueHero?: HeroClassId;
  unlockTool?: SkillUnlockId;
  /** Map display position (% of valley board width/height) */
  boardX: number;
  boardY: number;
  brief: string;
}

export const CAMPAIGN_ZONES: CampaignZoneMeta[] = [
  {
    id: 'escape_pen',
    order: 1,
    name: 'Containment Wing',
    subtitle: 'Zone 01 · Breakout',
    mood: 'night',
    supplyReward: 80,
    rescueHero: 'brute',
    unlockTool: 'stone',
    boardX: 16,
    boardY: 78,
    brief: 'Start unarmed. Climb out the cell window, distract patrols with thrown stones, free Bruce, and breach the yard gate.',
  },
  {
    id: 'haven_road',
    order: 2,
    name: 'Haven Roadblock',
    subtitle: 'Zone 02 · Highway Ambush',
    mood: 'dawn',
    supplyReward: 100,
    rescueHero: 'skittish',
    unlockTool: 'pistol',
    boardX: 34,
    boardY: 62,
    brief: 'Slip through the guardhouse window to claim the Service Pistol and free Twitch. Cut compound power and seize the radio.',
  },
  {
    id: 'oakridge_mill',
    order: 3,
    name: 'Oakridge Lumber Mill',
    subtitle: 'Zone 03 · Foggy Timber Yard',
    mood: 'dawn',
    supplyReward: 120,
    rescueHero: 'crawler',
    boardX: 52,
    boardY: 72,
    brief: 'Vault timber cover, flank through the sawmill windows, rescue Vent from the maintenance shed, and silence the watchtower.',
  },
  {
    id: 'strip_mall',
    order: 4,
    name: 'Cedar Strip Mall',
    subtitle: 'Zone 04 · Shattered Storefronts',
    mood: 'night',
    supplyReward: 140,
    rescueHero: 'normie',
    unlockTool: 'c4',
    boardX: 64,
    boardY: 46,
    brief: 'Crash through storefront windows to flank patrols, grab C4 charges from the hardware bay, and free Hound.',
  },
  {
    id: 'substation',
    order: 5,
    name: 'Pine Ridge Substation',
    subtitle: 'Zone 05 · Blackout Grid',
    mood: 'night',
    supplyReward: 160,
    rescueHero: 'kamikaze',
    unlockTool: 'rifle',
    boardX: 76,
    boardY: 28,
    brief: 'Kill the twin transformer breakers, recover the 7.62mm Carbine Rifle, and unleash Fuse on the armored garrison.',
  },
  {
    id: 'civic_hq',
    order: 6,
    name: 'Civic Quarantine HQ',
    subtitle: 'Zone 06 · Final Stronghold',
    mood: 'dawn',
    supplyReward: 220,
    boardX: 86,
    boardY: 16,
    brief: 'Full pack assault on Commander Vance’s multi-wing fortress. Use every window flank, C4 breach, and exact headshot.',
  },
];

export interface SkillMeta {
  id: SkillUnlockId;
  name: string;
  cost: number;
  desc: string;
}

export const SKILL_CATALOG: SkillMeta[] = [
  {
    id: 'instinct',
    name: 'INSTINCT',
    cost: 60,
    desc: 'ADS auto-fires ONLY when crosshair sits directly on an enemy head.',
  },
  {
    id: 'stone',
    name: 'STONE LURE',
    cost: 30,
    desc: 'Throw stones to pull guards off patrol routes silently.',
  },
  {
    id: 'c4',
    name: 'C4 BREACH',
    cost: 80,
    desc: 'Plant and detonate remote charges on gates, barriers, or squads.',
  },
  {
    id: 'tough_hide',
    name: 'TOUGH HIDE',
    cost: 70,
    desc: '+1 max hit resilience before Cole goes down.',
  },
  {
    id: 'silent_step',
    name: 'SILENT STEP',
    cost: 50,
    desc: 'Quieter sprinting and faster window climb-through speed.',
  },
];

export interface CampaignSave {
  version: number;
  activeZoneId: CampaignZoneId;
  unlockedZones: CampaignZoneId[];
  capturedZones: CampaignZoneId[];
  supply: number;
  unlockedSkills: Record<SkillUnlockId, boolean>;
  unlockedHeroes: HeroClassId[];
  heroRanks: Record<HeroClassId, number>;
  selectedPair: [HeroClassId, HeroClassId];
  renderStyle: RenderStyleId;
}

const KEY = 'alpha_z_campaign_v13';

function createDefaultCampaign(): CampaignSave {
  return {
    version: 13,
    activeZoneId: 'escape_pen',
    // Zone 1 (Escape Pen) & Zone 2 (Haven Road) open from start; Zones 3-6 unlock sequentially
    unlockedZones: ['escape_pen', 'haven_road'],
    capturedZones: [],
    supply: 25,
    unlockedSkills: {
      stone: false,
      pistol: false,
      instinct: false,
      c4: false,
      rifle: false,
      tough_hide: false,
      silent_step: false,
    },
    unlockedHeroes: ['brute', 'skittish'],
    heroRanks: {
      normie: 1,
      brute: 1,
      crawler: 1,
      skittish: 1,
      kamikaze: 1,
    },
    selectedPair: ['brute', 'skittish'],
    renderStyle: 'graphic_noir',
  };
}

class CampaignStore {
  private state: CampaignSave;

  constructor() {
    this.state = this.load();
  }

  private load(): CampaignSave {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
      if (!raw) return createDefaultCampaign();
      const parsed = JSON.parse(raw) as Partial<CampaignSave>;
      const def = createDefaultCampaign();
      return {
        ...def,
        ...parsed,
        unlockedSkills: { ...def.unlockedSkills, ...(parsed.unlockedSkills ?? {}) },
        heroRanks: { ...def.heroRanks, ...(parsed.heroRanks ?? {}) },
        unlockedZones: Array.isArray(parsed.unlockedZones) && parsed.unlockedZones.length > 0
          ? Array.from(new Set([...def.unlockedZones, ...parsed.unlockedZones]))
          : def.unlockedZones,
        capturedZones: Array.isArray(parsed.capturedZones) ? parsed.capturedZones : [],
        unlockedHeroes: Array.isArray(parsed.unlockedHeroes) && parsed.unlockedHeroes.length > 0
          ? parsed.unlockedHeroes
          : def.unlockedHeroes,
        selectedPair: Array.isArray(parsed.selectedPair) && parsed.selectedPair.length === 2
          ? [parsed.selectedPair[0], parsed.selectedPair[1]]
          : def.selectedPair,
        renderStyle: parsed.renderStyle ?? 'graphic_noir',
      };
    } catch {
      return createDefaultCampaign();
    }
  }

  private save(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(KEY, JSON.stringify(this.state));
      }
    } catch {
      // ignore storage quota errors
    }
  }

  public getState(): CampaignSave {
    return this.state;
  }

  public getZoneMeta(id: CampaignZoneId): CampaignZoneMeta {
    return CAMPAIGN_ZONES.find((z) => z.id === id) ?? CAMPAIGN_ZONES[0];
  }

  public setActiveZone(id: CampaignZoneId): void {
    if (!this.state.unlockedZones.includes(id)) {
      this.state.unlockedZones.push(id);
    }
    this.state.activeZoneId = id;
    this.save();
  }

  public addSupply(amount: number): number {
    this.state.supply = Math.max(0, Math.round(this.state.supply + amount));
    this.save();
    return this.state.supply;
  }

  public unlockSkillFree(skill: SkillUnlockId): void {
    if (!this.state.unlockedSkills[skill]) {
      this.state.unlockedSkills[skill] = true;
      this.save();
    }
  }

  public buySkill(skill: SkillUnlockId): boolean {
    if (this.state.unlockedSkills[skill]) return false;
    const meta = SKILL_CATALOG.find((s) => s.id === skill);
    if (!meta || this.state.supply < meta.cost) return false;
    this.state.supply -= meta.cost;
    this.state.unlockedSkills[skill] = true;
    this.save();
    return true;
  }

  public unlockHero(cls: HeroClassId): boolean {
    if (this.state.unlockedHeroes.includes(cls)) return false;
    this.state.unlockedHeroes.push(cls);
    this.save();
    return true;
  }

  public getUpgradeCost(cls: HeroClassId): number {
    const rank = this.state.heroRanks[cls] ?? 1;
    if (rank >= 4) return 0;
    return 45 + (rank - 1) * 30;
  }

  public upgradeHero(cls: HeroClassId): boolean {
    const rank = this.state.heroRanks[cls] ?? 1;
    if (rank >= 4) return false;
    const cost = this.getUpgradeCost(cls);
    if (this.state.supply < cost) return false;
    this.state.supply -= cost;
    this.state.heroRanks[cls] = rank + 1;
    this.save();
    return true;
  }

  public setSelectedPair(pair: [HeroClassId, HeroClassId]): void {
    this.state.selectedPair = [pair[0], pair[1]];
    this.save();
  }

  public setRenderStyle(style: RenderStyleId): void {
    this.state.renderStyle = style;
    this.save();
  }

  public markZoneCaptured(id: CampaignZoneId): { nextZone: CampaignZoneMeta | null; reward: number } {
    const meta = this.getZoneMeta(id);
    const firstClear = !this.state.capturedZones.includes(id);
    if (firstClear) {
      this.state.capturedZones.push(id);
    }
    if (meta.rescueHero) this.unlockHero(meta.rescueHero);
    if (meta.unlockTool) this.unlockSkillFree(meta.unlockTool);

    const reward = firstClear ? meta.supplyReward : Math.round(meta.supplyReward * 0.4);
    this.state.supply += reward;

    const next = CAMPAIGN_ZONES.find((z) => z.order === meta.order + 1) ?? null;
    if (next && !this.state.unlockedZones.includes(next.id)) {
      this.state.unlockedZones.push(next.id);
    }
    this.save();
    return { nextZone: next, reward };
  }

  public reset(): void {
    this.state = createDefaultCampaign();
    this.save();
  }
}

export const campaignStore = new CampaignStore();
