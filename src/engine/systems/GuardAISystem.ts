// Pure Guard AI perception & archetype helpers extracted from LevelSession.

import type { GuardDef, HumanArchetype } from '../../types';
import { getEnemyArchetypeSpec } from '../../data/enemies';
import type { HumanEntity, ObstacleRuntime } from '../world/RaidWorld';

export interface GuardVisionConfig {
  hp: number;
  speed: number;
  damage: number;
  fireRange: number;
  fireInterval: number;
  defaultName: string;
  coneColor: number;
  visionRange: number;
  halfAngleDeg: number;
  isElevated: boolean;
}

export function computeGuardSpawnConfig(
  def: GuardDef,
  counterDoublePatrols: boolean
): GuardVisionConfig {
  const spec = getEnemyArchetypeSpec(def.archetype);
  const visionMult = counterDoublePatrols ? 1.15 : 1.0;
  return {
    hp: spec.hp,
    speed: spec.speed,
    damage: spec.damage,
    fireRange: spec.fireRange,
    fireInterval: spec.fireInterval,
    defaultName: spec.defaultName,
    coneColor: spec.coneColor,
    visionRange: Math.max(5.5, (def.visionRange || 10) * visionMult),
    halfAngleDeg: def.visionHalfAngleDeg || 32,
    isElevated: Boolean(def.watchtowerId || def.rooftopBuildingId),
  };
}

/** Returns true if a guard should flee/panic instead of engaging in combat. */
export function isCivilianArchetype(archetype: HumanArchetype): boolean {
  return getEnemyArchetypeSpec(archetype).isCivilian;
}

/** Computes effective illumination multiplier on a target point given blackout & nearby lights. */
export function computeBlackoutVisionMult(
  blackoutActive: boolean,
  isTargetIndoors: boolean
): number {
  return blackoutActive && !isTargetIndoors ? 0.62 : 1.0;
}

/** Finds nearest active (non-destroyed, still-armed) alarm post within `maxDist`. */
export function findNearestActiveAlarm(
  obstacles: readonly ObstacleRuntime[],
  fromX: number,
  fromZ: number,
  maxDist = Infinity
): ObstacleRuntime | null {
  let best: ObstacleRuntime | null = null;
  let bestD = maxDist;
  for (const obs of obstacles) {
    if (obs.destroyed || obs.def.kind !== 'alarm_post' || !obs.alarmActive) continue;
    const d = Math.hypot(obs.def.x - fromX, obs.def.z - fromZ);
    if (d < bestD) {
      bestD = d;
      best = obs;
    }
  }
  return best;
}

/** Finds nearest living human matching elevation filter. */
export function findNearestLivingHuman(
  humans: readonly HumanEntity[],
  fromX: number,
  fromZ: number,
  groundOnly: boolean,
  maxDist = Infinity
): HumanEntity | null {
  let best: HumanEntity | null = null;
  let bestD = maxDist;
  for (const h of humans) {
    if (!h.alive) continue;
    if (groundOnly && (h.inWatchtowerId || h.rooftopBuildingId)) continue;
    const d = Math.hypot(h.pos.x - fromX, h.pos.z - fromZ);
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}
