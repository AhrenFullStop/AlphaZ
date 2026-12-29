import type {
  AlphaPerkId,
  BaseJobStation,
  HeroTraitId,
  HeroZombieState,
  MasteryTracks,
  ViralStrainId,
  ZombieClass,
} from '../types';

export interface AlphaPerkSpec {
  id: AlphaPerkId;
  name: string;
  tagline: string;
  statTag: string;
  supplyCost: number;
  mutagenCost: number;
  accentHex: string;
}

export const ALPHA_PERKS: AlphaPerkSpec[] = [
  {
    id: 'cannibal_clotting',
    name: 'Cannibal Clotting',
    tagline: 'Bites heal +18 HP instantly',
    statTag: '+18 HP / BITE',
    supplyCost: 35,
    mutagenCost: 16,
    accentHex: '#4ade80',
  },
  {
    id: 'night_person',
    name: 'Night Person',
    tagline: '+25% speed & stealth in fog/rain/night',
    statTag: '+25% DARK',
    supplyCost: 40,
    mutagenCost: 18,
    accentHex: '#a78bfa',
  },
  {
    id: 'bloody_mess',
    name: 'Bloody Mess',
    tagline: 'Headshots & blasts deal +20% + panic',
    statTag: '+20% CRIT',
    supplyCost: 45,
    mutagenCost: 22,
    accentHex: '#ef4444',
  },
  {
    id: 'ghost_haven',
    name: 'Ghost of Haven',
    tagline: '-30% detection speed & silent landings',
    statTag: '-30% DETECT',
    supplyCost: 40,
    mutagenCost: 20,
    accentHex: '#38bdf8',
  },
  {
    id: 'demo_savant',
    name: 'Demo Savant',
    tagline: '+35% blast radius & free oil ignition',
    statTag: '+35% BLAST',
    supplyCost: 50,
    mutagenCost: 24,
    accentHex: '#f97316',
  },
  {
    id: 'alpha_dominance',
    name: 'Alpha Dominance',
    tagline: '+40% Alpha Reflex & Hero Overdrive charge',
    statTag: '+40% REFLEX',
    supplyCost: 55,
    mutagenCost: 28,
    accentHex: '#facc15',
  },
];

export interface HeroTraitSpec {
  id: HeroTraitId;
  name: string;
  shortTag: string;
  desc: string;
  accentHex: string;
  hpMult?: number;
  speedMult?: number;
  damageMult?: number;
  stealthMult?: number;
}

export const HERO_TRAITS: Record<HeroTraitId, HeroTraitSpec> = {
  night_owl: {
    id: 'night_owl',
    name: 'Night Owl',
    shortTag: '+20% DARK',
    desc: '+20% speed & vision evasion at night/rain',
    accentHex: '#a78bfa',
    speedMult: 1.15,
    stealthMult: 0.8,
  },
  pyromaniac: {
    id: 'pyromaniac',
    name: 'Pyromaniac',
    shortTag: '+28% DMG',
    desc: '+28% attack & blast damage near fire/oil',
    accentHex: '#f97316',
    damageMult: 1.28,
  },
  silent_steps: {
    id: 'silent_steps',
    name: 'Silent Steps',
    shortTag: '-40% NOISE',
    desc: '40% harder for guards to spot or hear',
    accentHex: '#38bdf8',
    stealthMult: 0.6,
  },
  bullet_sponge: {
    id: 'bullet_sponge',
    name: 'Bullet Sponge',
    shortTag: '+30% HP',
    desc: 'Reinforced hide absorbs 30% extra punishment',
    accentHex: '#4ade80',
    hpMult: 1.3,
  },
  adrenaline: {
    id: 'adrenaline',
    name: 'Adrenaline Rush',
    shortTag: '+22% SPD',
    desc: 'Fast sprint surge & quicker overdrive build',
    accentHex: '#facc15',
    speedMult: 1.22,
  },
  acid_blood: {
    id: 'acid_blood',
    name: 'Acid Blood',
    shortTag: 'CORROSIVE',
    desc: '+18% bite damage & weakens Heavy shields',
    accentHex: '#84cc16',
    damageMult: 1.18,
  },
};

export const HERO_TRAIT_LIST: HeroTraitSpec[] = Object.values(HERO_TRAITS);

export interface ViralStrainSpec {
  id: ViralStrainId;
  name: string;
  shortTag: string;
  effect: string;
  mutagenCost: number;
  hexColor: number;
  accentHex: string;
}

export const VIRAL_STRAINS: Record<ViralStrainId, ViralStrainSpec> = {
  standard: {
    id: 'standard',
    name: 'Wild Strain',
    shortTag: 'BASE',
    effect: 'Balanced feral baseline',
    mutagenCost: 0,
    hexColor: 0x4ade80,
    accentHex: '#4ade80',
  },
  acid: {
    id: 'acid',
    name: 'Acid Splice',
    shortTag: 'ACID',
    effect: 'Melts Riot Heavy shields + DoT',
    mutagenCost: 22,
    hexColor: 0xa3e635,
    accentHex: '#a3e635',
  },
  cryo: {
    id: 'cryo',
    name: 'Cryo Splice',
    shortTag: 'CRYO',
    effect: 'Slows hit guards by 45% for 4s',
    mutagenCost: 24,
    hexColor: 0x38bdf8,
    accentHex: '#38bdf8',
  },
  emp: {
    id: 'emp',
    name: 'EMP Splice',
    shortTag: 'EMP',
    effect: 'Shorts nearby lights, alarms & radios',
    mutagenCost: 28,
    hexColor: 0xc084fc,
    accentHex: '#c084fc',
  },
};

export const VIRAL_STRAIN_LIST: ViralStrainSpec[] = Object.values(VIRAL_STRAINS);

export interface BaseJobStationSpec {
  id: BaseJobStation;
  name: string;
  shortLabel: string;
  bonusDesc: string;
  accentHex: string;
}

export const BASE_JOB_STATIONS: Record<BaseJobStation, BaseJobStationSpec> = {
  radio_dish: {
    id: 'radio_dish',
    name: 'Radio Dish',
    shortLabel: 'RECON',
    bonusDesc: 'Pre-reveals alarms & +25% fog on raid start',
    accentHex: '#38bdf8',
  },
  scrap_forge: {
    id: 'scrap_forge',
    name: 'Scrap Forge',
    shortLabel: 'SCRAP',
    bonusDesc: '+20 Supplies & +1 free C4 every raid',
    accentHex: '#f97316',
  },
  mutagen_vat: {
    id: 'mutagen_vat',
    name: 'Mutagen Vat',
    shortLabel: 'VIRAL',
    bonusDesc: '+10 Mutagen & +1 viral ammo every raid',
    accentHex: '#4ade80',
  },
  perimeter_watch: {
    id: 'perimeter_watch',
    name: 'Perimeter Watch',
    shortLabel: 'GUARD',
    bonusDesc: '+15% Alpha Reflex charge & blocks raids',
    accentHex: '#facc15',
  },
};

export const BASE_JOB_LIST: BaseJobStationSpec[] = Object.values(BASE_JOB_STATIONS);

export interface BaseJobBonuses {
  revealAlarms: boolean;
  bonusSupplies: number;
  bonusMutagen: number;
  bonusC4: number;
  bonusAmmo: number;
  reflexChargeMult: number;
  assigned: Array<{ heroId: ZombieClass; job: BaseJobStation }>;
}

export function getBaseJobBonuses(
  heroes: Record<ZombieClass, HeroZombieState>,
  selectedHeroes: ZombieClass[]
): BaseJobBonuses {
  const deployed = new Set(selectedHeroes);
  const out: BaseJobBonuses = {
    revealAlarms: false,
    bonusSupplies: 0,
    bonusMutagen: 0,
    bonusC4: 0,
    bonusAmmo: 0,
    reflexChargeMult: 1.0,
    assigned: [],
  };
  for (const h of Object.values(heroes)) {
    if (!h.unlocked || deployed.has(h.id) || !h.baseJob) continue;
    out.assigned.push({ heroId: h.id, job: h.baseJob });
    if (h.baseJob === 'radio_dish') out.revealAlarms = true;
    if (h.baseJob === 'scrap_forge') {
      out.bonusSupplies += 20;
      out.bonusC4 += 1;
    }
    if (h.baseJob === 'mutagen_vat') {
      out.bonusMutagen += 10;
      out.bonusAmmo += 1;
    }
    if (h.baseJob === 'perimeter_watch') {
      out.reflexChargeMult += 0.15;
    }
  }
  return out;
}

export const MASTERY_THRESHOLDS = [0, 80, 220, 420, 700, 1050];

export function getMasteryLevel(xp: number): { level: number; progress: number } {
  const clamped = Math.max(0, xp);
  let level = 1;
  for (let i = 1; i < MASTERY_THRESHOLDS.length; i++) {
    if (clamped >= MASTERY_THRESHOLDS[i]) level = i + 1;
  }
  const floor = MASTERY_THRESHOLDS[Math.min(level - 1, MASTERY_THRESHOLDS.length - 1)];
  const next = MASTERY_THRESHOLDS[level] ?? floor + 1;
  const progress = level >= MASTERY_THRESHOLDS.length ? 1 : Math.min(1, (clamped - floor) / Math.max(1, next - floor));
  return { level, progress };
}

export function getMasteryBonuses(mastery: MasteryTracks): {
  stealthMult: number;
  headshotMult: number;
  heroStatMult: number;
} {
  const p = getMasteryLevel(mastery.predator).level - 1;
  const m = getMasteryLevel(mastery.marksman).level - 1;
  const a = getMasteryLevel(mastery.packAlpha).level - 1;
  return {
    stealthMult: Math.max(0.65, 1 - p * 0.06),
    headshotMult: 1 + m * 0.08,
    heroStatMult: 1 + a * 0.07,
  };
}
