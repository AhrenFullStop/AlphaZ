// Pure 5-Hero Specialist & Feral Ally AI target-selection & separation helpers extracted from LevelSession.

import type { ObstacleDef } from '../../types';
import type { ObstacleRuntime, ZombieEntity } from '../world/RaidWorld';

export function findSabotageTarget(
  z: ZombieEntity,
  obstacles: readonly ObstacleRuntime[]
): ObstacleRuntime | null {
  const isActiveSab = (o: ObstacleRuntime): boolean =>
    !o.destroyed &&
    ((o.def.kind === 'generator' && o.generatorActive) ||
      (o.def.kind === 'alarm_post' && o.alarmActive) ||
      (o.def.kind === 'lamp_pole' && o.powered));

  if (z.targetObstacleId) {
    const assigned = obstacles.find((o) => o.def.id === z.targetObstacleId && isActiveSab(o));
    if (assigned) return assigned;
  }

  let best: ObstacleRuntime | null = null;
  let bestDist = 18.0;
  for (const obs of obstacles) {
    if (!isActiveSab(obs)) continue;
    const d = Math.hypot(obs.def.x - z.pos.x, obs.def.z - z.pos.z);
    if (d < bestDist) {
      bestDist = d;
      best = obs;
    }
  }
  return best;
}

export function findBruteBreakableTarget(
  z: ZombieEntity,
  obstacles: readonly ObstacleRuntime[]
): ObstacleRuntime | null {
  const isBreakable = (k: ObstacleDef['kind']): boolean =>
    k === 'wall_wood_weak' || k === 'crate' || k === 'barrier' || k === 'feral_cage';

  if (z.targetObstacleId) {
    const assigned = obstacles.find(
      (o) => o.def.id === z.targetObstacleId && !o.destroyed && isBreakable(o.def.kind)
    );
    if (assigned) return assigned;
  }
  return null;
}

/** Computes soft steering separation impulse so deployed Heroes never overlap on top of each other. */
export function computeZombieSeparationVector(
  z: ZombieEntity,
  allZombies: readonly ZombieEntity[]
): { x: number; z: number } {
  let pushX = 0;
  let pushZ = 0;
  const minDist = z.zClass === 'brute' ? 1.15 : 0.85;
  for (const other of allZombies) {
    if (!other.alive || !other.active || other.id === z.id) continue;
    const dx = z.pos.x - other.pos.x;
    const dz = z.pos.z - other.pos.z;
    const dSq = dx * dx + dz * dz;
    if (dSq > 1e-5 && dSq < minDist * minDist) {
      const d = Math.sqrt(dSq);
      const f = (minDist - d) / minDist;
      pushX += (dx / d) * f;
      pushZ += (dz / d) * f;
    }
  }
  return { x: pushX, z: pushZ };
}
