// World builder helpers extracted from LevelSession (perimeter outlines & generator power cables).

import * as THREE from 'three';
import type { LevelDef } from '../../types';
import type { ObstacleRuntime } from '../world/RaidWorld';

export function buildPerimeterDropOutline(
  perimeterGroup: THREE.Group,
  level: LevelDef
): void {
  const b = level.compoundBounds;
  const pts = [
    new THREE.Vector3(b.minX - 0.8, 0.22, b.minZ - 0.8),
    new THREE.Vector3(b.maxX + 0.8, 0.22, b.minZ - 0.8),
    new THREE.Vector3(b.maxX + 0.8, 0.22, b.maxZ + 0.8),
    new THREE.Vector3(b.minX - 0.8, 0.22, b.maxZ + 0.8),
    new THREE.Vector3(b.minX - 0.8, 0.22, b.minZ - 0.8),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  perimeterGroup.add(new THREE.Line(geo, mat));
  perimeterGroup.visible = false;
}

export function buildGeneratorPowerLines(
  powerLineGroup: THREE.Group,
  obstacles: readonly ObstacleRuntime[],
  hasTacticalOptics: boolean
): void {
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.25,
    depthTest: !hasTacticalOptics,
  });

  for (const gen of obstacles) {
    if (gen.def.kind !== 'generator' || !gen.def.powersIds) continue;
    for (const targetId of gen.def.powersIds) {
      const tower = obstacles.find((o) => o.def.id === targetId);
      if (!tower) continue;
      const pts = [
        new THREE.Vector3(gen.def.x, 0.2, gen.def.z),
        new THREE.Vector3((gen.def.x + tower.def.x) * 0.5, 0.12, gen.def.z),
        new THREE.Vector3(tower.def.x, 0.2, tower.def.z),
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, lineMat.clone());
      line.userData = { generatorId: gen.def.id };
      powerLineGroup.add(line);
    }
  }
  lineMat.dispose();
}
