import type { ZombieClass } from '../types';

export type StrainType = 'FERAL' | 'VENOM' | 'TECH' | 'ARMORED' | 'VOLATILE';

export type MoveEffectKind =
  | 'none'
  | 'bleed'
  | 'stagger'
  | 'armor_break'
  | 'shock'
  | 'guard'
  | 'frenzy'
  | 'drain'
  | 'volatile_burst';

export interface ColosseumMove {
  id: string;
  name: string;
  type: StrainType;
  power: number;
  accuracy: number; // 0..1
  cooldown: number; // 0 = always ready
  effect: MoveEffectKind;
  shortDesc: string;
}

export interface ColosseumTierSpec {
  tierIndex: number;
  name: string;
  handler: string;
  tagline: string;
  enemyLevel: 1 | 2 | 3 | 4 | 5;
  enemies: Array<{ zClass: ZombieClass; callsign: string; cosmetic: string }>;
  rewardXp: number;
  rewardSupplies: number;
  rewardMutagen: number;
  rewardMeat: number;
}

export const STRAIN_TYPE_BY_CLASS: Record<ZombieClass, StrainType> = {
  normie: 'FERAL',
  crawler: 'VENOM',
  skittish: 'TECH',
  brute: 'ARMORED',
  kamikaze: 'VOLATILE',
};

export const STRAIN_COLOR: Record<StrainType, string> = {
  FERAL: '#4ade80',
  VENOM: '#38bdf8',
  TECH: '#a78bfa',
  ARMORED: '#f97316',
  VOLATILE: '#ef4444',
};

/** Pentagon rock-paper-scissors: FERAL > TECH > VOLATILE > VENOM > ARMORED > FERAL */
export function getTypeMultiplier(attackType: StrainType, defenderType: StrainType): number {
  const strong: Record<StrainType, StrainType> = {
    FERAL: 'TECH',
    TECH: 'VOLATILE',
    VOLATILE: 'VENOM',
    VENOM: 'ARMORED',
    ARMORED: 'FERAL',
  };
  if (strong[attackType] === defenderType) return 1.5;
  if (strong[defenderType] === attackType) return 0.7;
  return 1.0;
}

export const HERO_MOVES: Record<ZombieClass, ColosseumMove[]> = {
  normie: [
    { id: 'h_slash', name: 'RAZOR CLAW', type: 'FERAL', power: 26, accuracy: 0.98, cooldown: 0, effect: 'none', shortDesc: 'Fast reliable feral strike' },
    { id: 'h_rip', name: 'THROAT LUNGE', type: 'FERAL', power: 36, accuracy: 0.90, cooldown: 1, effect: 'bleed', shortDesc: 'High dmg • Inflicts BLEED' },
    { id: 'h_feast', name: 'SAVAGE BITE', type: 'VENOM', power: 24, accuracy: 0.95, cooldown: 2, effect: 'drain', shortDesc: 'Heals 40% of damage dealt' },
    { id: 'h_howl', name: 'PACK FRENZY', type: 'FERAL', power: 0, accuracy: 1.0, cooldown: 2, effect: 'frenzy', shortDesc: '+45% ATK for 2 turns' },
  ],
  crawler: [
    { id: 'c_spit', name: 'ACID BILE', type: 'VENOM', power: 28, accuracy: 0.96, cooldown: 0, effect: 'armor_break', shortDesc: 'Melts armor • -30% DEF' },
    { id: 'c_ambush', name: 'VENT AMBUSH', type: 'VENOM', power: 38, accuracy: 0.92, cooldown: 1, effect: 'bleed', shortDesc: 'Lethal lunge • Inflicts BLEED' },
    { id: 'c_gnaw', name: 'ANKLE SEVER', type: 'FERAL', power: 26, accuracy: 0.94, cooldown: 2, effect: 'stagger', shortDesc: '35% chance to STAGGER foe' },
    { id: 'c_coil', name: 'SHADOW COIL', type: 'VENOM', power: 0, accuracy: 1.0, cooldown: 2, effect: 'guard', shortDesc: 'Halves next incoming hit' },
  ],
  skittish: [
    { id: 's_jolt', name: 'ARC SHIV', type: 'TECH', power: 26, accuracy: 0.98, cooldown: 0, effect: 'none', shortDesc: 'Quick electrified slash' },
    { id: 's_emp', name: 'EMP OVERLOAD', type: 'TECH', power: 35, accuracy: 0.92, cooldown: 1, effect: 'shock', shortDesc: 'Shorts volatile foes • SHOCK' },
    { id: 's_flash', name: 'BREAKER FLASH', type: 'TECH', power: 22, accuracy: 0.95, cooldown: 2, effect: 'stagger', shortDesc: 'Blinds & STAGGERS target' },
    { id: 's_wire', name: 'COPPER GUARD', type: 'ARMORED', power: 0, accuracy: 1.0, cooldown: 2, effect: 'guard', shortDesc: 'Halves damage + charges ATK' },
  ],
  brute: [
    { id: 'b_slam', name: 'REBAR SLAM', type: 'ARMORED', power: 32, accuracy: 0.95, cooldown: 0, effect: 'none', shortDesc: 'Heavy concrete club smash' },
    { id: 'b_charge', name: 'RIOT CHARGE', type: 'ARMORED', power: 44, accuracy: 0.88, cooldown: 2, effect: 'stagger', shortDesc: 'Massive impact • STAGGERS' },
    { id: 'b_brace', name: 'IRON MANTLE', type: 'ARMORED', power: 0, accuracy: 1.0, cooldown: 2, effect: 'guard', shortDesc: 'Fortifies DEF & heals 15%' },
    { id: 'b_crush', name: 'JAW BREAKER', type: 'FERAL', power: 36, accuracy: 0.90, cooldown: 1, effect: 'armor_break', shortDesc: 'Shatters target armor' },
  ],
  kamikaze: [
    { id: 'k_scorch', name: 'FLARE THRASH', type: 'VOLATILE', power: 30, accuracy: 0.96, cooldown: 0, effect: 'bleed', shortDesc: 'Burning swipe • Seared wound' },
    { id: 'k_vent', name: 'GAS RUPTURE', type: 'VOLATILE', power: 40, accuracy: 0.90, cooldown: 1, effect: 'armor_break', shortDesc: 'Superheated blast • -DEF' },
    { id: 'k_det', name: 'OVERPRESSURE', type: 'VOLATILE', power: 58, accuracy: 0.94, cooldown: 2, effect: 'volatile_burst', shortDesc: 'Huge blast • 15% self recoil' },
    { id: 'k_ignite', name: 'FUSE SURGE', type: 'VOLATILE', power: 0, accuracy: 1.0, cooldown: 2, effect: 'frenzy', shortDesc: '+45% ATK volatile surge' },
  ],
};

export const COLOSSEUM_TIERS: ColosseumTierSpec[] = [
  {
    tierIndex: 0,
    name: 'SCRAPYARD CAGE',
    handler: 'HANDLER "RATS" KOVACS',
    tagline: 'Rookie pit bout • Great for levelling Lv1–2 fighters & recruiting VENT',
    enemyLevel: 1,
    enemies: [
      { zClass: 'normie', callsign: 'STRAY MUTT', cosmetic: 'dog_collar' },
      { zClass: 'crawler', callsign: 'WILD VENT', cosmetic: 'gasmask' },
    ],
    rewardXp: 55,
    rewardSupplies: 30,
    rewardMutagen: 14,
    rewardMeat: 2,
  },
  {
    tierIndex: 1,
    name: 'QUARANTINE KENNEL',
    handler: 'WARDEN CHEN',
    tagline: 'Tech & Striker clash • Recruit TWITCH if weakened below 45% HP!',
    enemyLevel: 2,
    enemies: [
      { zClass: 'skittish', callsign: 'WILD TWITCH', cosmetic: 'nvg_goggles' },
      { zClass: 'normie', callsign: 'PIT REAPER', cosmetic: 'barbed_crown' },
    ],
    rewardXp: 85,
    rewardSupplies: 48,
    rewardMutagen: 22,
    rewardMeat: 2,
  },
  {
    tierIndex: 2,
    name: 'WARD 9 GAUNTLET',
    handler: 'DOC MERCER-EX',
    tagline: 'Heavyweight cage • Recruit BRUCE or BOOMER mid-bout!',
    enemyLevel: 3,
    enemies: [
      { zClass: 'brute', callsign: 'IRON BRUCE', cosmetic: 'riot_helm' },
      { zClass: 'kamikaze', callsign: 'FUSE BOOMER', cosmetic: 'hazard_cone' },
    ],
    rewardXp: 125,
    rewardSupplies: 70,
    rewardMutagen: 34,
    rewardMeat: 3,
  },
  {
    tierIndex: 3,
    name: 'ALPHA CHAMPIONSHIP',
    handler: 'PIT KING "THE BUTCHER"',
    tagline: 'Elite championship title bout • Huge XP & Mutagen payout!',
    enemyLevel: 4,
    enemies: [
      { zClass: 'brute', callsign: 'WARLORD', cosmetic: 'war_spikes' },
      { zClass: 'kamikaze', callsign: 'MAGMA CORE', cosmetic: 'molten_core' },
    ],
    rewardXp: 185,
    rewardSupplies: 110,
    rewardMutagen: 55,
    rewardMeat: 4,
  },
];
