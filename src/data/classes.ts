import type {
  AlphaUpgradeSpec,
  HeroCosmeticSpec,
  HeroMood,
  HeroSkillNode,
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

export const HERO_XP_THRESHOLDS: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 0,
  2: 60,
  3: 160,
  4: 320,
  5: 560,
};

export function getHeroLevelFromXp(xp: number): 1 | 2 | 3 | 4 | 5 {
  if (xp >= HERO_XP_THRESHOLDS[5]) return 5;
  if (xp >= HERO_XP_THRESHOLDS[4]) return 4;
  if (xp >= HERO_XP_THRESHOLDS[3]) return 3;
  if (xp >= HERO_XP_THRESHOLDS[2]) return 2;
  return 1;
}

export function getHeroXpProgress(hero: Pick<HeroZombieState, 'level' | 'xp'>): {
  current: number;
  needed: number;
  ratio: number;
  isMax: boolean;
} {
  if (hero.level >= 5) return { current: 1, needed: 1, ratio: 1, isMax: true };
  const floor = HERO_XP_THRESHOLDS[hero.level];
  const next = HERO_XP_THRESHOLDS[(hero.level + 1) as 2 | 3 | 4 | 5];
  const cur = Math.max(0, (hero.xp ?? 0) - floor);
  const span = Math.max(1, next - floor);
  return { current: cur, needed: span, ratio: Math.min(1, cur / span), isMax: false };
}

export function createInitialHeroes(): Record<ZombieClass, HeroZombieState> {
  const make = (id: ZombieClass): HeroZombieState => ({
    id,
    callsign: ZOMBIE_CLASSES[id].defaultCallsign,
    unlocked: false,
    level: 1,
    xp: 0,
    battlesWon: 0,
    hunger: 90,
    ravenousUnlocked: false,
    raidsCompleted: 0,
    kills: 0,
    unlockedSkills: [],
    unlockedCosmetics: ['default'],
    equippedCosmetic: 'default',
  });
  return {
    normie: make('normie'),
    crawler: make('crawler'),
    skittish: make('skittish'),
    brute: make('brute'),
    kamikaze: make('kamikaze'),
  };
}

export const HERO_OVERDRIVE_META: Record<ZombieClass, { name: string; desc: string; color: string }> = {
  normie: { name: 'Bloodhound Howl', desc: 'Reveals nearby guards & +40% pack speed 6s', color: '#4ade80' },
  crawler: { name: 'Acid Tunnel', desc: 'Corrosive dash melting Heavy shields & stuns', color: '#38bdf8' },
  skittish: { name: 'Grid Overload', desc: 'EMP blast kills nearby lights, alarms & radios', color: '#a78bfa' },
  brute: { name: 'Seismic Slam', desc: 'Shockwave knocks down guards & shatters walls', color: '#f97316' },
  kamikaze: { name: 'Cluster Melt', desc: 'Ignites volatile shockwave ring + panics yard', color: '#ef4444' },
};

export const HERO_SKILL_TREES: Record<ZombieClass, HeroSkillNode[]> = {
  normie: [
    { id: 'h_pack_instinct', heroId: 'normie', name: 'Scent Tracker', shortDesc: 'Spots unseen patrols • +25 HP', tier: 0, treeX: 50, treeY: 16, requires: [], supplyCost: 20, mutagenCost: 8, hpBonus: 25, speedBonus: 0.4 },
    { id: 'h_feral_lunge', heroId: 'normie', name: 'Pounce Tackle', shortDesc: 'Leap-pins runners • +0.8 SPD', tier: 1, treeX: 25, treeY: 50, requires: ['h_pack_instinct'], supplyCost: 30, mutagenCost: 14, speedBonus: 0.8 },
    { id: 'h_jagged_fangs', heroId: 'normie', name: 'Corpse Howl', shortDesc: 'Lures nearby guards • +10 DMG', tier: 1, treeX: 75, treeY: 50, requires: ['h_pack_instinct'], supplyCost: 30, mutagenCost: 14, damageBonus: 10 },
    { id: 'h_ghost_runner', heroId: 'normie', name: 'Shadow Stalk', shortDesc: 'Silent crouch sprint • -30% Noise', tier: 2, treeX: 25, treeY: 84, requires: ['h_feral_lunge'], supplyCost: 45, mutagenCost: 22, speedBonus: 0.7, stealthBonus: 0.3 },
    { id: 'h_alpha_hound', heroId: 'normie', name: 'Bloodhound Howl', shortDesc: 'ACTIVE: Pack Frenzy & Wallhack', tier: 2, treeX: 75, treeY: 84, requires: ['h_jagged_fangs'], supplyCost: 50, mutagenCost: 24, hpBonus: 55, damageBonus: 14 },
  ],
  crawler: [
    { id: 'v_greased_rails', heroId: 'crawler', name: 'Silent Ducts', shortDesc: 'Zero grate clang • +0.5 SPD', tier: 0, treeX: 50, treeY: 16, requires: [], supplyCost: 20, mutagenCost: 8, speedBonus: 0.5, stealthBonus: 0.15 },
    { id: 'v_ghost_drag', heroId: 'crawler', name: 'Low Profile', shortDesc: 'Invisible in fog • -35% Detect', tier: 1, treeX: 25, treeY: 50, requires: ['v_greased_rails'], supplyCost: 30, mutagenCost: 14, stealthBonus: 0.35, speedBonus: 0.35 },
    { id: 'v_tendon_rip', heroId: 'crawler', name: 'Tendon Slash', shortDesc: 'Cripples guard legs • +12 DMG', tier: 1, treeX: 75, treeY: 50, requires: ['v_greased_rails'], supplyCost: 30, mutagenCost: 14, damageBonus: 12, hpBonus: 20 },
    { id: 'v_phantom_vent', heroId: 'crawler', name: 'Acid Trail', shortDesc: 'Leaves slow snare • Zero Alarm', tier: 2, treeX: 25, treeY: 84, requires: ['v_ghost_drag'], supplyCost: 45, mutagenCost: 22, speedBonus: 0.75, stealthBonus: 0.25 },
    { id: 'v_bone_claws', heroId: 'crawler', name: 'Acid Tunnel', shortDesc: 'ACTIVE: Melts Riot Shields', tier: 2, treeX: 75, treeY: 84, requires: ['v_tendon_rip'], supplyCost: 48, mutagenCost: 22, hpBonus: 35, damageBonus: 16 },
  ],
  skittish: [
    { id: 't_insulated', heroId: 'skittish', name: 'Wire Snipper', shortDesc: 'Cuts lamps silently • Fast Sabo', tier: 0, treeX: 50, treeY: 16, requires: [], supplyCost: 22, mutagenCost: 10, speedBonus: 0.4, sabotageSpeedBonus: 0.35 },
    { id: 't_blackout', heroId: 'skittish', name: 'Breaker Leech', shortDesc: '2x Sabotage • Spore Cloak', tier: 1, treeX: 25, treeY: 50, requires: ['t_insulated'], supplyCost: 32, mutagenCost: 15, sabotageSpeedBonus: 0.5, stealthBonus: 0.25 },
    { id: 't_panic_dash', heroId: 'skittish', name: 'Smoke Scatter', shortDesc: 'Drops haze when hit • +0.9 SPD', tier: 1, treeX: 75, treeY: 50, requires: ['t_insulated'], supplyCost: 32, mutagenCost: 15, speedBonus: 0.9, hpBonus: 25 },
    { id: 't_emp_surge', heroId: 'skittish', name: 'Grid Overload', shortDesc: 'ACTIVE: EMP Kills All Lights', tier: 2, treeX: 25, treeY: 84, requires: ['t_blackout'], supplyCost: 48, mutagenCost: 24, sabotageSpeedBonus: 0.8, stealthBonus: 0.25 },
    { id: 't_iron_nerves', heroId: 'skittish', name: 'Iron Nerves', shortDesc: 'Stops fleeing • +50 HP / +12 DMG', tier: 2, treeX: 75, treeY: 84, requires: ['t_panic_dash'], supplyCost: 48, mutagenCost: 24, hpBonus: 50, damageBonus: 12 },
  ],
  brute: [
    { id: 'b_riot_plates', heroId: 'brute', name: 'Riot Plates', shortDesc: 'Deflects pellets • +70 HP', tier: 0, treeX: 50, treeY: 16, requires: [], supplyCost: 25, mutagenCost: 12, hpBonus: 70 },
    { id: 'b_juggernaut', heroId: 'brute', name: 'Double-Wall Charge', shortDesc: 'Chain-smashes cover • +0.65 SPD', tier: 1, treeX: 25, treeY: 50, requires: ['b_riot_plates'], supplyCost: 38, mutagenCost: 18, speedBonus: 0.65, hpBonus: 40 },
    { id: 'b_rebar_fists', heroId: 'brute', name: 'Shield Crusher', shortDesc: 'Shatters Heavy riot shields', tier: 1, treeX: 75, treeY: 50, requires: ['b_riot_plates'], supplyCost: 38, mutagenCost: 18, damageBonus: 18 },
    { id: 'b_unstoppable', heroId: 'brute', name: 'Fastball Boost', shortDesc: 'TEAM-UP: Roof Toss • +140 HP', tier: 2, treeX: 25, treeY: 84, requires: ['b_juggernaut'], supplyCost: 58, mutagenCost: 28, hpBonus: 140 },
    { id: 'b_siege_king', heroId: 'brute', name: 'Seismic Slam', shortDesc: 'ACTIVE: AoE Knockdown Blast', tier: 2, treeX: 75, treeY: 84, requires: ['b_rebar_fists'], supplyCost: 58, mutagenCost: 28, damageBonus: 26, speedBonus: 0.4 },
  ],
  kamikaze: [
    { id: 'k_volatile_mix', heroId: 'kamikaze', name: 'Oil Igniter', shortDesc: 'Lights slicks on contact • +1m', tier: 0, treeX: 50, treeY: 16, requires: [], supplyCost: 25, mutagenCost: 12, blastRadiusBonus: 1.0, damageBonus: 20 },
    { id: 'k_adrenaline', heroId: 'kamikaze', name: 'Fuse Sprint', shortDesc: 'Detonation rush • +0.9 SPD', tier: 1, treeX: 25, treeY: 50, requires: ['k_volatile_mix'], supplyCost: 36, mutagenCost: 18, speedBonus: 0.9 },
    { id: 'k_shrapnel', heroId: 'kamikaze', name: 'Spore Shrapnel', shortDesc: 'Blasts panic nearby guards', tier: 1, treeX: 75, treeY: 50, requires: ['k_volatile_mix'], supplyCost: 36, mutagenCost: 18, damageBonus: 35, hpBonus: 30 },
    { id: 'k_overpressure', heroId: 'kamikaze', name: 'Shockwave Core', shortDesc: '+2.0m Blast & Breaker Kill', tier: 2, treeX: 25, treeY: 84, requires: ['k_adrenaline'], supplyCost: 55, mutagenCost: 26, blastRadiusBonus: 2.0, speedBonus: 0.4 },
    { id: 'k_thermobaric', heroId: 'kamikaze', name: 'Cluster Melt', shortDesc: 'ACTIVE: Twin Fireball Ring', tier: 2, treeX: 75, treeY: 84, requires: ['k_shrapnel'], supplyCost: 58, mutagenCost: 28, damageBonus: 60, hpBonus: 40 },
  ],
};

export const HERO_COSMETICS: Record<ZombieClass, HeroCosmeticSpec[]> = {
  normie: [
    { id: 'default', heroId: 'normie', name: 'Torn Hoodie', tagline: 'Original street predator', supplyCost: 0, accentHex: '#4ade80' },
    { id: 'barbed_crown', heroId: 'normie', name: 'Barbed Crown', tagline: 'Razor wire skull halo', supplyCost: 25, accentHex: '#94a3b8' },
    { id: 'dog_collar', heroId: 'normie', name: 'Spiked Collar', tagline: 'Crimson iron hound collar', supplyCost: 40, accentHex: '#ef4444' },
    { id: 'hood_gold', heroId: 'normie', name: 'Raider Gold', tagline: 'Gilded pauldrons & chestplate', supplyCost: 65, accentHex: '#eab308' },
  ],
  crawler: [
    { id: 'default', heroId: 'crawler', name: 'Hospital Rags', tagline: 'Bloodstained ward scrubs', supplyCost: 0, accentHex: '#38bdf8' },
    { id: 'gasmask', heroId: 'crawler', name: 'Ward Mask', tagline: 'Cracked cyan respirator', supplyCost: 25, accentHex: '#0ea5e9' },
    { id: 'vent_blades', heroId: 'crawler', name: 'Duct Blades', tagline: 'Strapped scrap wrist-shivs', supplyCost: 45, accentHex: '#cbd5e1' },
    { id: 'neon_spines', heroId: 'crawler', name: 'Bio Spines', tagline: 'Glowing cyan dorsal spikes', supplyCost: 65, accentHex: '#22d3ee' },
  ],
  skittish: [
    { id: 'default', heroId: 'skittish', name: 'Rain Poncho', tagline: 'Oversized storm saboteur', supplyCost: 0, accentHex: '#a78bfa' },
    { id: 'nvg_goggles', heroId: 'skittish', name: 'Tri-Lens NVG', tagline: 'Violet night-vision optics', supplyCost: 30, accentHex: '#c084fc' },
    { id: 'spark_hood', heroId: 'skittish', name: 'Tesla Coils', tagline: 'Twin copper arc antennas', supplyCost: 45, accentHex: '#f59e0b' },
    { id: 'copper_crown', heroId: 'skittish', name: 'Breaker King', tagline: 'Salvaged copper crown & pad', supplyCost: 65, accentHex: '#d97706' },
  ],
  brute: [
    { id: 'default', heroId: 'brute', name: 'Riot Brute', tagline: 'Iron jaw & ripped riot vest', supplyCost: 0, accentHex: '#f97316' },
    { id: 'riot_helm', heroId: 'brute', name: 'Cracked Visor', tagline: 'Shattered SWAT riot helm', supplyCost: 30, accentHex: '#fb923c' },
    { id: 'steel_chains', heroId: 'brute', name: 'Iron Mantle', tagline: 'Heavy padlocked steel chains', supplyCost: 50, accentHex: '#94a3b8' },
    { id: 'war_spikes', heroId: 'brute', name: 'Furnace Siege', tagline: 'Rebar spikes & ember chest', supplyCost: 75, accentHex: '#ea580c' },
  ],
  kamikaze: [
    { id: 'default', heroId: 'kamikaze', name: 'Bio Canisters', tagline: 'Twin pressurized fuel tanks', supplyCost: 0, accentHex: '#ef4444' },
    { id: 'hazard_cone', heroId: 'kamikaze', name: 'Road Cone', tagline: 'Impaled highway cone hat', supplyCost: 25, accentHex: '#f97316' },
    { id: 'flare_pack', heroId: 'kamikaze', name: 'Flare Rig', tagline: 'Triple burning road flares', supplyCost: 45, accentHex: '#fde047' },
    { id: 'molten_core', heroId: 'kamikaze', name: 'Molten Ribs', tagline: 'Exposed glowing magma core', supplyCost: 75, accentHex: '#dc2626' },
  ],
};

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
  const lvlScale = 1 + (hero.level - 1) * 0.22;
  const spdLvl = 1 + (hero.level - 1) * 0.07;

  let bonusHp = 0;
  let bonusSpd = 0;
  let bonusDmg = 0;
  let bonusBlast = 0;
  const unlocked = new Set(hero.unlockedSkills ?? []);
  for (const node of HERO_SKILL_TREES[hero.id] ?? []) {
    if (!unlocked.has(node.id)) continue;
    bonusHp += node.hpBonus ?? 0;
    bonusSpd += node.speedBonus ?? 0;
    bonusDmg += node.damageBonus ?? 0;
    bonusBlast += node.blastRadiusBonus ?? 0;
  }

  return {
    maxHp: Math.max(30, Math.round((spec.maxHp * lvlScale + bonusHp) * meta.hpMult)),
    speed: Number(((spec.speed * spdLvl + bonusSpd) * meta.speedMult).toFixed(2)),
    damage: Math.max(6, Math.round((spec.damage * lvlScale + bonusDmg) * meta.damageMult)),
    blastRadius: Number(
      ((5.2 * (1 + (hero.level - 1) * 0.12) + bonusBlast) * meta.blastMult).toFixed(2)
    ),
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
  {
    id: 'berserk_syringe',
    name: 'Berserk Syringe Rifle',
    statTag: 'MIND-TURN DART',
    supplyCost: 65,
    mutagenCost: 32,
    requiresStrongholdId: 'r1_s2_strip_mall',
    unlocksWeapon: 'syringe',
    category: 'firearm',
  },
  {
    id: 'harpoon_crossbow',
    name: 'Harpoon Crossbow',
    statTag: 'BOLT REFUND',
    supplyCost: 70,
    mutagenCost: 30,
    requiresStrongholdId: 'r1_s1_oakridge',
    unlocksWeapon: 'crossbow',
    category: 'firearm',
  },
  {
    id: 'flare_gun',
    name: 'Incendiary Flare Gun',
    statTag: 'IGNITES OIL',
    supplyCost: 60,
    mutagenCost: 28,
    requiresStrongholdId: 'r1_s3_pinecrest_hoa',
    unlocksWeapon: 'flare',
    category: 'firearm',
  },
];
