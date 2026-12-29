import type { BuildingInteriorDef, ObstacleDef } from '../../types';

interface WallOpening {
  offset?: number;
  width: number;
  kind: 'door' | 'wall_wood_weak' | 'vent';
  id?: string;
  tagLabel?: string;
}

interface RoomWallSpec {
  north?: WallOpening;
  south?: WallOpening;
  west?: WallOpening;
  east?: WallOpening;
}

const WALL_T = 0.6;

/**
 * Generates clean, non-overlapping exterior wall segments for an enterable BuildingInteriorDef
 * with walkable doorways, optional Brute-breakable wooden walls, and optional Crawler vents.
 */
export function buildRoomWalls(b: BuildingInteriorDef, spec: RoomWallSpec): ObstacleDef[] {
  const obs: ObstacleDef[] = [];
  const h = b.wallHeight;
  const halfW = b.w / 2;
  const halfD = b.d / 2;

  const addHorizontalSide = (side: 'north' | 'south', zPos: number, opening?: WallOpening) => {
    const minX = b.x - halfW;
    const maxX = b.x + halfW;
    if (!opening) {
      obs.push({
        id: `${b.id}_w_${side}`,
        kind: 'wall_concrete',
        x: b.x,
        z: zPos,
        w: b.w,
        d: WALL_T,
        h,
      });
      return;
    }
    const center = b.x + (opening.offset ?? 0);
    const gapMin = center - opening.width / 2;
    const gapMax = center + opening.width / 2;
    const leftLen = gapMin - minX;
    const rightLen = maxX - gapMax;
    if (leftLen > 0.3) {
      obs.push({
        id: `${b.id}_w_${side}_l`,
        kind: 'wall_concrete',
        x: minX + leftLen / 2,
        z: zPos,
        w: leftLen,
        d: WALL_T,
        h,
      });
    }
    if (rightLen > 0.3) {
      obs.push({
        id: `${b.id}_w_${side}_r`,
        kind: 'wall_concrete',
        x: gapMax + rightLen / 2,
        z: zPos,
        w: rightLen,
        d: WALL_T,
        h,
      });
    }
    if (opening.kind === 'wall_wood_weak') {
      obs.push({
        id: opening.id ?? `${b.id}_weak_${side}`,
        kind: 'wall_wood_weak',
        x: center,
        z: zPos,
        w: opening.width - 0.1,
        d: WALL_T,
        h: Math.min(h, 3),
        tagLabel: opening.tagLabel ?? 'Weak Wall',
      });
    } else if (opening.kind === 'vent') {
      obs.push({
        id: opening.id ?? `${b.id}_vent_${side}`,
        kind: 'vent',
        x: center,
        z: zPos,
        w: opening.width - 0.1,
        d: 1.0,
        h: 0.9,
        tagLabel: opening.tagLabel ?? 'Crawl Vent',
      });
    }
  };

  const addVerticalSide = (side: 'west' | 'east', xPos: number, opening?: WallOpening) => {
    const minZ = b.z - halfD + WALL_T + 0.05;
    const maxZ = b.z + halfD - WALL_T - 0.05;
    const span = maxZ - minZ;
    if (!opening) {
      obs.push({
        id: `${b.id}_w_${side}`,
        kind: 'wall_concrete',
        x: xPos,
        z: (minZ + maxZ) / 2,
        w: WALL_T,
        d: span,
        h,
      });
      return;
    }
    const center = b.z + (opening.offset ?? 0);
    const gapMin = center - opening.width / 2;
    const gapMax = center + opening.width / 2;
    const topLen = gapMin - minZ;
    const botLen = maxZ - gapMax;
    if (topLen > 0.3) {
      obs.push({
        id: `${b.id}_w_${side}_n`,
        kind: 'wall_concrete',
        x: xPos,
        z: minZ + topLen / 2,
        w: WALL_T,
        d: topLen,
        h,
      });
    }
    if (botLen > 0.3) {
      obs.push({
        id: `${b.id}_w_${side}_s`,
        kind: 'wall_concrete',
        x: xPos,
        z: gapMax + botLen / 2,
        w: WALL_T,
        d: botLen,
        h,
      });
    }
    if (opening.kind === 'wall_wood_weak') {
      obs.push({
        id: opening.id ?? `${b.id}_weak_${side}`,
        kind: 'wall_wood_weak',
        x: xPos,
        z: center,
        w: WALL_T,
        d: opening.width - 0.1,
        h: Math.min(h, 3),
        tagLabel: opening.tagLabel ?? 'Weak Wall',
      });
    } else if (opening.kind === 'vent') {
      obs.push({
        id: opening.id ?? `${b.id}_vent_${side}`,
        kind: 'vent',
        x: xPos,
        z: center,
        w: 1.0,
        d: opening.width - 0.1,
        h: 0.9,
        tagLabel: opening.tagLabel ?? 'Crawl Vent',
      });
    }
  };

  addHorizontalSide('north', b.z - halfD + WALL_T / 2, spec.north);
  addHorizontalSide('south', b.z + halfD - WALL_T / 2, spec.south);
  addVerticalSide('west', b.x - halfW + WALL_T / 2, spec.west);
  addVerticalSide('east', b.x + halfW - WALL_T / 2, spec.east);
  return obs;
}

// =========================================================================
// BUILDING DEFINITIONS PER LEVEL
// =========================================================================

