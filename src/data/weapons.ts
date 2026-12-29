// Data-driven firearm definitions for ALPHA Z — single source of truth for ballistics,
// ADS auto-fire lock timings, recoil, noise, and tactical obstacle breaching.

export type FirearmId = 'pistol' | 'shotgun';

export interface WeaponSpec {
  id: FirearmId;
  name: string;
  shortLabel: string;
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
}

export const WEAPONS: Record<FirearmId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'Suppressed Pistol',
    shortLabel: 'SHOOT',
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
  },
  shotgun: {
    id: 'shotgun',
    name: 'Breacher Shotgun',
    shortLabel: 'SHOTGUN',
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
  },
};

export const WEAPON_LIST: readonly WeaponSpec[] = [WEAPONS.pistol, WEAPONS.shotgun];
