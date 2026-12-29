// Pure Blueprint perimeter-drop & snap-target calculations extracted from LevelSession.

import type { LevelDef, Vec2, ZombieClass } from '../../types';
import type { ObstacleRuntime } from '../world/RaidWorld';

export function projectToPerimeterDrop(
  x: number,
  z: number,
  level: LevelDef
): { dropPos: Vec2; wasInside: boolean } {
  const b = level.compoundBounds;
  const margin = 2.2;
  const halfW = level.mapWidth * 0.48;
  const halfD = level.mapDepth * 0.48;
  const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

  const inside = x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;
  if (!inside) {
    return {
      dropPos: { x: clamp(x, halfW), z: clamp(z, halfD) },
      wasInside: false,
    };
  }

  const dLeft = Math.abs(x - b.minX);
  const dRight = Math.abs(b.maxX - x);
  const dTop = Math.abs(z - b.minZ);
  const dBot = Math.abs(b.maxZ - z);
  const minD = Math.min(dLeft, dRight, dTop, dBot);

  let dx = x;
  let dz = z;
  if (minD === dLeft) dx = b.minX - margin;
  else if (minD === dRight) dx = b.maxX + margin;
  else if (minD === dTop) dz = b.minZ - margin;
  else dz = b.maxZ + margin;

  return {
    dropPos: { x: clamp(dx, halfW), z: clamp(dz, halfD) },
    wasInside: true,
  };
}

export function findSnapObstacle(
  x: number,
  z: number,
  zClass: ZombieClass,
  obstacles: readonly ObstacleRuntime[],
  radius = 3.4
): ObstacleRuntime | null {
  let best: ObstacleRuntime | null = null;
  let bestDist = radius;

  for (const obs of obstacles) {
    if (obs.destroyed) continue;
    const k = obs.def.kind;
    const relevant =
      (zClass === 'brute' &&
        (k === 'wall_wood_weak' || k === 'crate' || k === 'barrier' || k === 'feral_cage')) ||
      (zClass === 'crawler' && (k === 'vent' || k === 'gate')) ||
      (zClass === 'skittish' && (k === 'generator' || k === 'alarm_post' || k === 'lamp_pole')) ||
      (zClass === 'kamikaze' && (k === 'propane' || k === 'wall_wood_weak' || k === 'barrier')) ||
      k === 'gate' ||
      k === 'alarm_post' ||
      k === 'propane' ||
      k === 'feral_cage';

    if (!relevant) continue;
    const d = Math.hypot(obs.def.x - x, obs.def.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = obs;
    }
  }
  return best;
}
