import * as THREE from 'three';
import type { HumanArchetype, ObstacleDef, ZombieClass } from '../types';
import {
  createBespokeAlphaZRig,
  createBespokeHumanRig,
  createBespokeZombieRig,
} from './characterArt';
import { attachHighlightHelper, enableShadows, type AnimatedRig, type ObstacleMeshHandle } from './props/shared';
import { buildArchitectureObstacle } from './props/architecture';
import { buildTacticalObstacle } from './props/tacticalProps';
import { buildHazardObstacle } from './props/hazardsVehicles';

export {
  addStylizedOutline,
  type AnimatedRig,
  type BiteReticleHandle,
  type BuildingInteriorHandle,
  type ObstacleMeshHandle,
  type RigAnimState,
} from './props/shared';
export { createBiteReticle, createBuildingInteriorMesh, createC4Mesh } from './props/buildings';

export function createAlphaZMesh(): AnimatedRig {
  return createBespokeAlphaZRig(false);
}

export function createCoopPartnerMesh(): AnimatedRig {
  return createBespokeAlphaZRig(true);
}

export function createZombieMesh(zClass: ZombieClass, cosmetic = 'default'): AnimatedRig {
  return createBespokeZombieRig(zClass, cosmetic);
}

export function createHumanMesh(archetype: HumanArchetype): AnimatedRig {
  return createBespokeHumanRig(archetype);
}

export function createObstacleMesh(def: ObstacleDef): ObstacleMeshHandle {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);
  group.rotation.y = def.rotY ?? 0;
  const handle: ObstacleMeshHandle = {
    group,
    setHighlighted: attachHighlightHelper(group),
  };
  if (
    !buildArchitectureObstacle(def, group, handle) &&
    !buildTacticalObstacle(def, group, handle) &&
    !buildHazardObstacle(def, group, handle)
  ) {
    // Fallback no-op
  }
  enableShadows(group);
  return handle;
}
