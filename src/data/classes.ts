import type {
  AlphaUpgradeSpec,
  HeroMood,
  HeroZombieState,
  ZombieClass,
  ZombieClassSpec,
} from '../types';

export const MAX_HERO_DEPLOY_SOLO = 2;
export const MAX_HERO_DEPLOY_COOP_PER_PLAYER = 1;

export const ZOMBIE_CLASS_ORDER: ZombieClass[] = [
  'normie',
  'crawler',
  'skittish',
  'brute',
  'kamikaze',
];

export const ZOMBIE_CLASSES: Record<ZombieClass, ZombieClassSpec> = {
  normie: {
    id: 'normie',
    name: 'Normie',
    defaultCallsign: 'HOUND',
    shortTag: 'STRIKER',
    role: 'Fast, balanced flanker & all-round attacker',
    pros: 'Fast sprint • Balanced HP & bite',
    cons: 'No vent/wall breach • Alerts guards',
    color: '#4ade80',
    hexColor: 0x4ade80,
    maxHp: 115,
    speed: 4.5,
    damage: 24,
    upkeep: 1,
    evolveMutagenCost: 0,
    canBreakWalls: false,
    canCrawlVents: false,
    canSabotageEquipment: false,
    isKamikaze: false,
    raisesImmediateAlarm: false,
    stealthNoiseMult: 1.0,
    unlockStrongholdId: 'r0_escape_pen',
    upgradeCostSupplies: [35, 65],
    upgradeCostMutagen: [15, 30],
    ravenousMutagenCost: 22,
  },
  crawler: {
    id: 'crawler',
    name: 'Crawler',
    defaultCallsign: 'VENT',
    shortTag: 'STEALTH',
    role: 'Legless • Slips vents, opens gates, stays unseen',
    pros: 'Vents & gates • Unlikely to raise alarms',
    cons: 'Slow crawl • Low HP if caught',
    color: '#38bdf8',
    hexColor: 0x38bdf8,
    maxHp: 68,
    speed: 2.35,
    damage: 18,
    upkeep: 1,
    evolveMutagenCost: 20,
    canBreakWalls: false,
    canCrawlVents: true,
    canSabotageEquipment: false,
    isKamikaze: false,
    raisesImmediateAlarm: false,
    stealthNoiseMult: 0.34,
    unlockStrongholdId: 'r1_s1_oakridge',
    upgradeCostSupplies: [40, 70],
    upgradeCostMutagen: [18, 34],
    ravenousMutagenCost: 24,
  },
  skittish: {
    id: 'skittish',
    name: 'Twitch',
    defaultCallsign: 'TWITCH',
    shortTag: 'SABOTEUR',
    role: 'Sneaks around cover to cut lights, breakers & alarms',
    pros: 'Disables lights, breakers & alarms silently',
    cons: 'Cowardly — flees when spotted or shot',
    color: '#a78bfa',
    hexColor: 0xa78bfa,
    maxHp: 74,
    speed: 3.85,
    damage: 10,
    upkeep: 1,
    evolveMutagenCost: 25,
    canBreakWalls: false,
    canCrawlVents: false,
    canSabotageEquipment: true,
    isKamikaze: false,
    raisesImmediateAlarm: false,
    stealthNoiseMult: 0.42,
    unlockStrongholdId: 'r1_s2_strip_mall',
    upgradeCostSupplies: [45, 75],
    upgradeCostMutagen: [20, 36],
    ravenousMutagenCost: 25,
  },
  brute: {
    id: 'brute',
    name: 'Bruce',
    defaultCallsign: 'BRUCE',
    shortTag: 'BREACHER',
    role: 'Armored tank that smashes walls & barriers',
    pros: 'Huge HP • Smashes walls & barriers',
    cons: 'Raises immediate base alarm on entry',
    color: '#f97316',
    hexColor: 0xf97316,
    maxHp: 280,
    speed: 2.65,
    damage: 44,
    upkeep: 2,
    evolveMutagenCost: 30,
    canBreakWalls: true,
    canCrawlVents: false,
    canSabotageEquipment: false,
    isKamikaze: false,
    raisesImmediateAlarm: true,
    stealthNoiseMult: 2.8,
    unlockStrongholdId: 'r1_s3_pinecrest_hoa',
    upgradeCostSupplies: [55, 90],
    upgradeCostMutagen: [24, 44],
    ravenousMutagenCost: 30,
  },
  kamikaze: {
    id: 'kamikaze',
    name: 'Boomer',
    defaultCallsign: 'BOOMER',
    shortTag: 'VOLATILE',
    role: 'Charges guard clusters and detonates in a bio-blast',
    pros: 'Wipes groups, barriers & propane in blast',
    cons: 'One-shot per raid • Loud & blast hazard',
    color: '#ef4444',
    hexColor: 0xef4444,
    maxHp: 90,
    speed: 4.9,
    damage: 135,
    upkeep: 2,
    evolveMutagenCost: 35,
    canBreakWalls: true,
    canCrawlVents: false,
    canSabotageEquipment: false,
    isKamikaze: true,
    raisesImmediateAlarm: false,
    stealthNoiseMult: 1.35,
    unlockStrongholdId: 'r2_s4_substation',
    upgradeCostSupplies: [60, 95],
    upgradeCostMutagen: [28, 48],
    ravenousMutagenCost: 32,
  },
};

export function createInitialHeroes(): Record<ZombieClass, HeroZombieState> {
  return {
    normie: {
      id: 'normie',
      callsign: ZOMBIE_CLASSES.normie.defaultCallsign,
      unlocked: false,
      level: 1,
      hunger: 90,
      ravenousUnlocked: false,
      raidsCompleted: 0,
      kills: 0,
    },
    crawler: {
      id: 'crawler',
      callsign: ZOMBIE_CLASSES.crawler.defaultCallsign,
      unlocked: false,
      level: 1,
      hunger: 90,
      ravenousUnlocked: false,
      raidsCompleted: 0,
      kills: 0,
    },
    skittish: {
      id: 'skittish',
      callsign: ZOMBIE_CLASSES.skittish.defaultCallsign,
      unlocked: false,
      level: 1,
      hunger: 90,
      ravenousUnlocked: false,
      raidsCompleted: 0,
      kills: 0,
    },
    brute: {
      id: 'brute',
      callsign: ZOMBIE_CLASSES.brute.defaultCallsign,
      unlocked: false,
      level: 1,
      hunger: 90,
      ravenousUnlocked: false,
      raidsCompleted: 0,
      kills: 0,
    },
    kamikaze: {
      id: 'kamikaze',
      callsign: ZOMBIE_CLASSES.kamikaze.defaultCallsign,
      unlocked: false,
      level: 1,
      hunger: 90,
      ravenousUnlocked: false,
      raidsCompleted: 0,
      kills: 0,
    },
  };
}

export function getHeroMood(hero: Pick<HeroZombieState, 'hunger' | 'ravenousUnlocked'>): HeroMood {
  if (hero.hunger >= 70) return 'fed';
  if (hero.hunger >= 35) return 'hungry';
  return hero.ravenousUnlocked ? 'ravenous' : 'starving';
}

export function getHeroMoodMeta(mood: HeroMood): {
  label: string;
  color: string;
  hpMult: number;
  speedMult: number;
  damageMult: number;
  blastMult: number;
} {
  switch (mood) {
    case 'fed':
      return {
        label: 'WELL-FED',
        color: '#4ade80',
        hpMult: 1.0,
        speedMult: 1.0,
        damageMult: 1.0,
        blastMult: 1.0,
      };
    case 'hungry':
      return {
        label: 'HUNGRY',
        color: '#f59e0b',
        hpMult: 0.84,
        speedMult: 0.9,
        damageMult: 0.88,
        blastMult: 0.92,
      };
    case 'starving':
      return {
        label: 'STARVING',
        color: '#94a3b8',
        hpMult: 0.62,
        speedMult: 0.78,
        damageMult: 0.74,
        blastMult: 0.8,
      };
    case 'ravenous':
      return {
        label: 'RAVENOUS',
        color: '#ef4444',
        hpMult: 0.72,
        speedMult: 1.38,
        damageMult: 1.65,
        blastMult: 1.35,
      };
  }
}

export function getHeroEffectiveStats(hero: HeroZombieState): {
  maxHp: number;
  speed: number;
  damage: number;
  blastRadius: number;
  mood: HeroMood;
  moodLabel: string;
  moodColor: string;
} {
  const spec = ZOMBIE_CLASSES[hero.id];
  const mood = getHeroMood(hero);
  const meta = getHeroMoodMeta(mood);
  const lvlScale = hero.level === 3 ? 1.48 : hero.level === 2 ? 1.22 : 1.0;
  const spdLvl = hero.level === 3 ? 1.16 : hero.level === 2 ? 1.08 : 1.0;

  return {
    maxHp: Math.max(30, Math.round(spec.maxHp * lvlScale * meta.hpMult)),
    speed: Number((spec.speed * spdLvl * meta.speedMult).toFixed(2)),
    damage: Math.max(6, Math.round(spec.damage * lvlScale * meta.damageMult)),
    blastRadius: Number((5.2 * (hero.level === 3 ? 1.28 : hero.level === 2 ? 1.14 : 1.0) * meta.blastMult).toFixed(2)),
    mood,
    moodLabel: meta.label,
    moodColor: meta.color,
  };
}

export const ALPHA_UPGRADES: AlphaUpgradeSpec[] = [
  {
    id: 'quiet_stride',
    name: 'Quiet Stride',
    statTag: '-35% NOISE',
    supplyCost: 30,
    mutagenCost: 12,
    requiresStrongholdId: 'r0_escape_pen',
    category: 'stealth',
  },
  {
    id: 'rapid_clotting',
    name: 'Rapid Clotting',
    statTag: '+35 HP / REGEN',
    supplyCost: 35,
    mutagenCost: 15,
    requiresStrongholdId: 'r0_escape_pen',
    category: 'body',
  },
  {
    id: 'tactical_optics',
    name: 'Tactical Optics',
    statTag: '+50% SCAN',
    supplyCost: 35,
    mutagenCost: 15,
    requiresStrongholdId: 'r1_s1_oakridge',
    category: 'optics',
  },
  {
    id: 'c4_satchel',
    name: 'C4 Satchel',
    statTag: '+2 C4 CHARGES',
    supplyCost: 40,
    mutagenCost: 18,
    requiresStrongholdId: 'r1_s2_strip_mall',
    category: 'explosive',
  },
  {
    id: 'suppressed_pistol',
    name: 'Suppressed .22',
    statTag: 'SILENT PISTOL',
    supplyCost: 55,
    mutagenCost: 25,
    requiresStrongholdId: 'r1_s3_pinecrest_hoa',
    unlocksWeapon: 'pistol',
    category: 'firearm',
  },
  {
    id: 'trench_shotgun',
    name: 'Trench Shotgun',
    statTag: 'BREACH SHOTGUN',
    supplyCost: 85,
    mutagenCost: 40,
    requiresStrongholdId: 'r2_s4_substation',
    unlocksWeapon: 'shotgun',
    category: 'firearm',
  },
];
