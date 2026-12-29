// Pure contextual Act-button resolver so gun ADS / firing can NEVER be silently hijacked
// by nearby doors, ladders, lures, or Plan Attack prompts.

import type { InteractKind, MissionHUDState, MissionPhase, WeaponId } from '../../types';

export interface ActContextInput {
  phase: MissionPhase;
  equippedWeapon: WeaponId;
  ammo: number;
  isAiming: boolean;
  isLensActive: boolean;
  biteUnlocked: boolean;
  lureUnlocked: boolean;
  blueprintUnlocked: boolean;
  plantedC4Count: number;
  hasBiteLock: boolean;
  biteIsStealth: boolean;
  chainTakedownReady?: boolean;
  interactKind: InteractKind | null;
  interactLabel: string;
}

export interface ActContextResult {
  label: string;
  kind: NonNullable<MissionHUDState['actKind']>;
}

function labelForInteract(kind: InteractKind): string {
  switch (kind) {
    case 'alarm':
      return 'DISABLE ALARM';
    case 'generator':
      return 'CUT POWER';
    case 'gate':
      return 'UNLOCK';
    case 'feral_cage':
      return 'OPEN CAGE';
    case 'plant_c4':
      return 'PLANT C4';
    case 'armory':
      return 'STEAL GUN';
    case 'cache':
      return 'LOOT';
    case 'ladder':
      return 'CLIMB';
    case 'revive_partner':
      return 'REVIVE';
    case 'intel_log':
      return 'READ INTEL';
    case 'team_up':
      return 'TEAM-UP';
    default:
      return 'SABOTAGE';
  }
}

function labelForWeapon(w: WeaponId): string {
  switch (w) {
    case 'shotgun':
      return 'SHOTGUN';
    case 'syringe':
      return 'DART';
    case 'crossbow':
      return 'BOLT';
    case 'flare':
      return 'FLARE';
    default:
      return 'SHOOT';
  }
}

export function resolveActContext(input: ActContextInput): ActContextResult {
  const armed = input.equippedWeapon !== 'none';

  // 1. While aiming down sights (ADS) with a firearm, ACT is strictly locked to FIRE / EMPTY!
  if (armed && input.isAiming && input.phase !== 'captured') {
    return {
      label: input.ammo > 0 ? 'FIRE' : 'EMPTY',
      kind: 'shoot',
    };
  }

  // 2. Post-capture free-roam looting & extract
  if (input.phase === 'captured') {
    if (input.interactKind) {
      return {
        label: (input.interactLabel || labelForInteract(input.interactKind)).slice(0, 12).toUpperCase(),
        kind: 'interact',
      };
    }
    return { label: 'EXTRACT', kind: 'extract' };
  }

  // 2b. Chain Takedown window after Death-From-Above or silent ambush!
  if (input.chainTakedownReady && input.biteUnlocked) {
    return { label: 'CHAIN!', kind: 'stealth_bite' };
  }

  // 3. Armed hip-fire priority: silent backstab > C4 detonate > close objective interact > binoculars lure > SHOOT (or NO AMMO)
  if (armed) {
    if (input.hasBiteLock && input.biteIsStealth && input.biteUnlocked) {
      return { label: 'AMBUSH', kind: 'stealth_bite' };
    }
    if (input.plantedC4Count > 0) {
      return { label: 'DETONATE', kind: 'detonate' };
    }
    if (input.interactKind) {
      return { label: labelForInteract(input.interactKind), kind: 'interact' };
    }
    if (input.isLensActive && input.lureUnlocked) {
      return { label: 'THROW LURE', kind: 'lure' };
    }
    if (input.ammo > 0) {
      return { label: labelForWeapon(input.equippedWeapon), kind: 'shoot' };
    }
    return { label: 'NO AMMO', kind: 'shoot' };
  }

  // 4. Unarmed melee / stealth priority
  if (input.plantedC4Count > 0 && !input.hasBiteLock) {
    return { label: 'DETONATE', kind: 'detonate' };
  }
  if (input.hasBiteLock && input.biteUnlocked) {
    return {
      label: input.biteIsStealth ? 'AMBUSH' : 'STRIKE',
      kind: input.biteIsStealth ? 'stealth_bite' : 'bite',
    };
  }
  if (input.interactKind) {
    return { label: labelForInteract(input.interactKind), kind: 'interact' };
  }
  if (input.isLensActive && input.lureUnlocked) {
    return { label: 'THROW LURE', kind: 'lure' };
  }
  if (input.phase === 'scout' && input.blueprintUnlocked) {
    return { label: 'PLAN ATTACK', kind: 'plan' };
  }
  if (input.lureUnlocked) {
    return { label: 'LURE STONE', kind: 'lure' };
  }
  return { label: 'STRIKE', kind: 'bite' };
}
