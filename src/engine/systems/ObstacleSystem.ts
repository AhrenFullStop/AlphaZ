// Obstacle visual & emergent hazard tick helpers extracted from LevelSession.

import type { ObstacleRuntime } from '../world/RaidWorld';

export interface ObstacleTickEvents {
  extinguishedOilIds: string[];
  burningOilPositions: Array<{ id: string; x: number; z: number }>;
}

/**
 * Updates cached dynamic obstacle animations (hazard lights, radio beacons, captive sway,
 * and burning oil_slick flame flicker/countdown) with zero allocations.
 */
export function tickObstacleVisuals(
  obstacles: readonly ObstacleRuntime[],
  dt: number,
  animTime: number
): ObstacleTickEvents {
  const extinguishedOilIds: string[] = [];
  const burningOilPositions: Array<{ id: string; x: number; z: number }> = [];

  for (const obs of obstacles) {
    if (obs.hazardMeshes && obs.hazardMeshes.length > 0) {
      const blinkOn = Math.sin(animTime * Math.PI * 3.2) > 0;
      for (const m of obs.hazardMeshes) m.visible = blinkOn;
    }
    if (obs.radioBeaconMeshes && obs.radioBeaconMeshes.length > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(animTime * 4.2 + obs.def.x * 0.3);
      for (const m of obs.radioBeaconMeshes) m.scale.setScalar(pulse);
    }
    if (obs.captiveSwayObj && !obs.cageOpened) {
      obs.captiveSwayObj.rotation.z = Math.sin(animTime * 2.4 + obs.def.z) * 0.14;
      obs.captiveSwayObj.position.x = Math.sin(animTime * 1.1) * 0.08;
    }
    if (obs.def.kind === 'oil_slick' && (obs.fireTimer ?? 0) > 0) {
      obs.fireTimer = Math.max(0, (obs.fireTimer ?? 0) - dt);
      if (obs.oilFireObj) {
        const flick = 0.88 + 0.2 * Math.sin(animTime * 18 + obs.def.x);
        obs.oilFireObj.scale.set(1.0, flick, 1.0);
      }
      if (obs.fireTimer <= 0) {
        obs.handle.setGeneratorActive?.(false);
        extinguishedOilIds.push(obs.def.id);
      } else {
        burningOilPositions.push({ id: obs.def.id, x: obs.def.x, z: obs.def.z });
      }
    }
  }

  return { extinguishedOilIds, burningOilPositions };
}

/** Returns IDs of nearby unlit oil slicks and locked feral cages within chain-reaction radius. */
export function findBlastChainTargets(
  obstacles: readonly ObstacleRuntime[],
  originX: number,
  originZ: number,
  radius = 4.8
): { oilIds: string[]; cageIds: string[] } {
  const oilIds: string[] = [];
  const cageIds: string[] = [];
  for (const obs of obstacles) {
    if (obs.destroyed) continue;
    const d = Math.hypot(obs.def.x - originX, obs.def.z - originZ);
    if (d > radius) continue;
    if (obs.def.kind === 'oil_slick' && (obs.fireTimer ?? 0) <= 0) {
      oilIds.push(obs.def.id);
    } else if (obs.def.kind === 'feral_cage' && !obs.cageOpened) {
      cageIds.push(obs.def.id);
    }
  }
  return { oilIds, cageIds };
}
