// Data-driven firearm & tactical ranged tool definitions for ALPHA Z 11.0.
// Single source of truth for ballistics, ADS auto-fire lock timings, recoil,
// Borderlands-inspired weapon mods (optic / barrel / payload), and breaches.

import type { EquippedWeaponMods, WeaponModId, WeaponModSlot } from '../types';

export type FirearmId = 'pistol' | 'shotgun' | 'syringe' | 'crossbow' | 'flare';

export interface WeaponSpec {
  id: FirearmId;
  name: string;
  shortLabel: string;
  tagline: string;
  defaultAmmo: number;
  maxAmmo: number;
  range: number;
  cooldownSec: number;
  baseDamage: number;
  headshotDamage: number;
  recoilPitch: number;
  recoilYaw: number;
  shake: number;
  /** Maximum angular deviation (degrees) from crosshair center for hip-fire target assist. */
  hipConeDeg: number;
  /** Maximum angular deviation (degrees) from crosshair center while aiming down sights (ADS). */
  adsConeDeg: number;
  /** Perpendicular distance (m) from the camera ray to the head center accepted as a headshot (hip-fire). */
  headTolHip: number;
  /** Perpendicular distance (m) from the camera ray to the head center accepted as a headshot (ADS). */
  headTolAds: number;
  /** Seconds holding ADS crosshair on a target's HEAD before crisp auto-fire triggers. */
  headAutoLockSec: number;
  /** Seconds holding ADS crosshair on a target's BODY or tactical prop before auto-fire triggers. */
  bodyAutoLockSec: number;
  isSilent: boolean;
  canBreachWood: boolean;
  splashRadius: number;
  accentHex: string;
  /** Optional tactical special behavior */
  special?: 'berserk_dart' | 'harpoon_retrieve' | 'flare_ignite';
}

export interface WeaponModSpec {
  id: WeaponModId;
  slot: WeaponModSlot;
  name: string;
  statTag: string;
  desc: string;
  supplyCost: number;
  mutagenCost: number;
  accentHex: string;
}

export const DEFAULT_WEAPON_MODS: EquippedWeaponMods = {
  optic: 'std_optic',
  barrel: 'std_barrel',
  payload: 'std_payload',
};

export const WEAPON_MODS: WeaponModSpec[] = [
  { id: 'std_optic', slot: 'optic', name: 'Iron Reflex', statTag: 'STANDARD', desc: 'Crisp baseline RMR dot', supplyCost: 0, mutagenCost: 0, accentHex: '#94a3b8' },
  { id: 'reflex_lock', slot: 'optic', name: 'Quick-Lock RMR', statTag: '-25% LOCK', desc: 'Faster ADS head auto-fire', supplyCost: 35, mutagenCost: 14, accentHex: '#facc15' },
  { id: 'thermal_optic', slot: 'optic', name: 'Thermal Lens', statTag: 'FOG VISION', desc: 'Pierces fog, rain & blackout', supplyCost: 48, mutagenCost: 22, accentHex: '#38bdf8' },
  { id: 'std_barrel', slot: 'barrel', name: 'Factory Tube', statTag: 'STANDARD', desc: 'Balanced velocity & sound', supplyCost: 0, mutagenCost: 0, accentHex: '#94a3b8' },
  { id: 'whisper_can', slot: 'barrel', name: 'Whisper Can', statTag: '-50% NOISE', desc: 'Halves gun hearing radius', supplyCost: 40, mutagenCost: 16, accentHex: '#4ade80' },
  { id: 'breach_choke', slot: 'barrel', name: 'Breach Choke', statTag: '+30% SHRED', desc: 'Breaks Heavy shields & walls', supplyCost: 45, mutagenCost: 18, accentHex: '#f97316' },
  { id: 'std_payload', slot: 'payload', name: 'FMJ / Slug', statTag: 'STANDARD', desc: 'Reliable kinetic impact', supplyCost: 0, mutagenCost: 0, accentHex: '#94a3b8' },
  { id: 'spore_rounds', slot: 'payload', name: 'Spore Rounds', statTag: 'PANIC CLOUD', desc: 'Headshots panic nearby guards', supplyCost: 50, mutagenCost: 24, accentHex: '#a3e635' },
  { id: 'emp_rounds', slot: 'payload', name: 'EMP Rounds', statTag: 'SHORT TECH', desc: 'Shots disable lamps & alarms', supplyCost: 55, mutagenCost: 26, accentHex: '#c084fc' },
];

export const WEAPONS: Record<FirearmId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'Suppressed Pistol',
    shortLabel: 'SHOOT',
    tagline: 'Silent precision headhunter',
    defaultAmmo: 4,
    maxAmmo: 5,
    range: 26.0,
    cooldownSec: 0.32,
    baseDamage: 42,
    headshotDamage: 125,
    recoilPitch: 0.026,
    recoilYaw: 0.01,
    shake: 0.12,
    hipConeDeg: 6.5,
    adsConeDeg: 4.2,
    headTolHip: 0.34,
    headTolAds: 0.46,
    headAutoLockSec: 0.11,
    bodyAutoLockSec: 0.22,
    isSilent: true,
    canBreachWood: false,
    splashRadius: 0,
    accentHex: '#f59e0b',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Breacher Shotgun',
    shortLabel: 'SHOTGUN',
    tagline: 'Wall-shredding close cannon',
    defaultAmmo: 2,
    maxAmmo: 3,
    range: 14.0,
    cooldownSec: 0.68,
    baseDamage: 82,
    headshotDamage: 160,
    recoilPitch: 0.085,
    recoilYaw: 0.028,
    shake: 0.45,
    hipConeDeg: 8.5,
    adsConeDeg: 6.0,
    headTolHip: 0.38,
    headTolAds: 0.50,
    headAutoLockSec: 0.13,
    bodyAutoLockSec: 0.24,
    isSilent: false,
    canBreachWood: true,
    splashRadius: 3.4,
    accentHex: '#ef4444',
  },
  syringe: {
    id: 'syringe',
    name: 'Berserk Syringe Rifle',
    shortLabel: 'DART',
    tagline: 'Turns hit guard against squad!',
    defaultAmmo: 2,
    maxAmmo: 3,
    range: 28.0,
    cooldownSec: 0.48,
    baseDamage: 18,
    headshotDamage: 45,
    recoilPitch: 0.02,
    recoilYaw: 0.008,
    shake: 0.08,
    hipConeDeg: 7.0,
    adsConeDeg: 4.8,
    headTolHip: 0.36,
    headTolAds: 0.48,
    headAutoLockSec: 0.12,
    bodyAutoLockSec: 0.20,
    isSilent: true,
    canBreachWood: false,
    splashRadius: 0,
    accentHex: '#a855f7',
    special: 'berserk_dart',
  },
  crossbow: {
    id: 'crossbow',
    name: 'Scrap Harpoon Crossbow',
    shortLabel: 'BOLT',
    tagline: 'Headshots refund bolts silently',
    defaultAmmo: 3,
    maxAmmo: 4,
    range: 30.0,
    cooldownSec: 0.52,
    baseDamage: 58,
    headshotDamage: 145,
    recoilPitch: 0.032,
    recoilYaw: 0.008,
    shake: 0.16,
    hipConeDeg: 6.8,
    adsConeDeg: 4.5,
    headTolHip: 0.36,
    headTolAds: 0.48,
    headAutoLockSec: 0.11,
    bodyAutoLockSec: 0.22,
    isSilent: true,
    canBreachWood: false,
    splashRadius: 0,
    accentHex: '#38bdf8',
    special: 'harpoon_retrieve',
  },
  flare: {
    id: 'flare',
    name: 'Incendiary Flare Gun',
    shortLabel: 'FLARE',
    tagline: 'Ignites oil & blinds patrols',
    defaultAmmo: 2,
    maxAmmo: 3,
    range: 30.0,
    cooldownSec: 0.62,
    baseDamage: 38,
    headshotDamage: 88,
    recoilPitch: 0.055,
    recoilYaw: 0.018,
    shake: 0.26,
    hipConeDeg: 7.5,
    adsConeDeg: 5.5,
    headTolHip: 0.40,
    headTolAds: 0.52,
    headAutoLockSec: 0.13,
    bodyAutoLockSec: 0.21,
    isSilent: false,
    canBreachWood: false,
    splashRadius: 4.2,
    accentHex: '#fb923c',
    special: 'flare_ignite',
  },
};

export const WEAPON_LIST: readonly WeaponSpec[] = [
  WEAPONS.pistol,
  WEAPONS.shotgun,
  WEAPONS.syringe,
  WEAPONS.crossbow,
  WEAPONS.flare,
];

export function getEffectiveWeaponSpec(
  id: FirearmId,
  mods?: Partial<EquippedWeaponMods>
): WeaponSpec & {
  noiseMult: number;
  armorBreakMult: number;
  thermalActive: boolean;
  sporePayload: boolean;
  empPayload: boolean;
} {
  const base = WEAPONS[id];
  const optic = mods?.optic ?? 'std_optic';
  const barrel = mods?.barrel ?? 'std_barrel';
  const payload = mods?.payload ?? 'std_payload';
  const lockScale = optic === 'reflex_lock' ? 0.75 : 1.0;
  return {
    ...base,
    headAutoLockSec: Number((base.headAutoLockSec * lockScale).toFixed(3)),
    bodyAutoLockSec: Number((base.bodyAutoLockSec * lockScale).toFixed(3)),
    baseDamage: Math.round(base.baseDamage * (barrel === 'breach_choke' ? 1.2 : 1.0)),
    headshotDamage: Math.round(base.headshotDamage * (barrel === 'breach_choke' ? 1.15 : 1.0)),
    canBreachWood: base.canBreachWood || barrel === 'breach_choke',
    noiseMult: barrel === 'whisper_can' ? 0.5 : 1.0,
    armorBreakMult: barrel === 'breach_choke' ? 1.35 : 1.0,
    thermalActive: optic === 'thermal_optic',
    sporePayload: payload === 'spore_rounds',
    empPayload: payload === 'emp_rounds',
  };
}
