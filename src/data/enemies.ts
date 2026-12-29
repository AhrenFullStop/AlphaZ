// Data-driven human defender & civilian archetype registry — single source of truth
// replacing scattered archetype switch statements across AI and combat systems.

import type { HumanArchetype } from '../types';

export interface EnemyArchetypeSpec {
  id: HumanArchetype;
  defaultName: string;
  hp: number;
  speed: number;
  damage: number;
  fireRange: number;
  fireInterval: number;
  coneColor: number;
  isCivilian: boolean;
  isBoss: boolean;
  hasFrontalShield: boolean;
  canCallReinforcements: boolean;
  parryCounterDamage: number;
}

export const ENEMY_ARCHETYPES: Record<HumanArchetype, EnemyArchetypeSpec> = {
  civilian: {
    id: 'civilian',
    defaultName: 'Civilian',
    hp: 35,
    speed: 2.0,
    damage: 0,
    fireRange: 0,
    fireInterval: 99,
    coneColor: 0xfde047,
    isCivilian: true,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 0,
  },
  guard: {
    id: 'guard',
    defaultName: 'Guard',
    hp: 65,
    speed: 2.45,
    damage: 18,
    fireRange: 12.0,
    fireInterval: 0.82,
    coneColor: 0xfde047,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 22,
  },
  shotgunner: {
    id: 'shotgunner',
    defaultName: 'Shotgunner',
    hp: 105,
    speed: 2.25,
    damage: 34,
    fireRange: 9.8,
    fireInterval: 1.15,
    coneColor: 0xfde047,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 32,
  },
  sniper: {
    id: 'sniper',
    defaultName: 'Sniper',
    hp: 60,
    speed: 2.05,
    damage: 36,
    fireRange: 22.0,
    fireInterval: 1.45,
    coneColor: 0xfde047,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 22,
  },
  pyro: {
    id: 'pyro',
    defaultName: 'Pyro Tech',
    hp: 95,
    speed: 2.3,
    damage: 24,
    fireRange: 6.8,
    fireInterval: 0.78,
    coneColor: 0xf97316,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 24,
  },
  heavy: {
    id: 'heavy',
    defaultName: 'Riot Heavy',
    hp: 145,
    speed: 2.3,
    damage: 24,
    fireRange: 10.5,
    fireInterval: 1.35,
    coneColor: 0xfde047,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: true,
    canCallReinforcements: false,
    parryCounterDamage: 14,
  },
  officer: {
    id: 'officer',
    defaultName: 'Comms Officer',
    hp: 65,
    speed: 3.1,
    damage: 15,
    fireRange: 15.0,
    fireInterval: 1.0,
    coneColor: 0xfde047,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: true,
    parryCounterDamage: 18,
  },
  raider: {
    id: 'raider',
    defaultName: 'Scavenger Raider',
    hp: 75,
    speed: 2.85,
    damage: 20,
    fireRange: 12.5,
    fireInterval: 0.9,
    coneColor: 0xf43f5e,
    isCivilian: false,
    isBoss: false,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 20,
  },
  nemesis_dale: {
    id: 'nemesis_dale',
    defaultName: 'Capt. Dale Vance',
    hp: 145,
    speed: 2.6,
    damage: 24,
    fireRange: 12.0,
    fireInterval: 0.92,
    coneColor: 0xfde047,
    isCivilian: false,
    isBoss: true,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 28,
  },
  nemesis_mara: {
    id: 'nemesis_mara',
    defaultName: 'Maj. Mara Kess',
    hp: 195,
    speed: 2.8,
    damage: 28,
    fireRange: 13.5,
    fireInterval: 0.80,
    coneColor: 0xf59e0b,
    isCivilian: false,
    isBoss: true,
    hasFrontalShield: false,
    canCallReinforcements: false,
    parryCounterDamage: 28,
  },
};

export function getEnemyArchetypeSpec(archetype: HumanArchetype): EnemyArchetypeSpec {
  return ENEMY_ARCHETYPES[archetype] ?? ENEMY_ARCHETYPES.guard;
}
