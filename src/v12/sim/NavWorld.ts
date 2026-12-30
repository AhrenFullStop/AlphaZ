export interface V2 {
  x: number;
  z: number;
}

export interface BoxCol {
  id?: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  h: number;
  y0?: number;
  /** True for chain-link fences / bars that allow vision & bullets to pass */
  see?: boolean;
  /** True for crouch-height tactical barriers that support Auto Cover-Lean */
  cover?: boolean;
  /** Temporarily disabled (opened door / broken fence panel) */
  off?: boolean;
  tag?: string;
}

export interface RoomBound {
  id?: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  roofY: number;
}

export interface DoorSim {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  mid: V2;
  kind: 'door' | 'gate' | 'wire' | 'cage';
  open: boolean;
  broken: boolean;
  hp: number;
  maxHp: number;
  box: BoxCol;
}

export interface WindowPortal {
  id: string;
  label: string;
  kind: 'window' | 'vault';
  /** Center of the sill/edge */
  mid: V2;
  /** Width of opening along its span */
  width: number;
  /** Height of the sill or vault top */
  sillY: number;
  /** Two clear landing points on opposite sides of the window or barrier */
  sideA: V2;
  sideB: V2;
  /** True once glass is shattered (or if open/vault) */
  broken: boolean;
  /** Optional glass BoxCol disabled when broken */
  glassBox?: BoxCol;
}

export interface LightSource {
  x: number;
  y: number;
  z: number;
  range: number;
  intensity: number;
  on: boolean;
  mains: boolean;
  spotDir?: { x: number; y: number; z: number };
  spotCos?: number;
}

export interface WorldBounds {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export type NavAgentKind = 'guard' | 'normie' | 'brute' | 'crawler' | 'skittish' | 'kamikaze';

export function dist2(a: V2, b: V2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function clamp(x: number, a = 0, b = 1): number {
  return Math.min(b, Math.max(a, x));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Yaw in radians where 0 faces +Z, PI/2 faces +X (matches Three.js Object3D yaw with forward = +Z) */
export function yawToRad(from: V2, to: V2): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

export function angleDiffRad(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function resolveCircleBoxes(
  pos: V2,
  radius: number,
  boxes: BoxCol[],
  bounds?: WorldBounds,
  yFoot = 0
): void {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      if (b.off) continue;
      const y0 = b.y0 ?? 0;
      if (yFoot > b.h - 0.1 || yFoot + 1.4 < y0) continue;
      const cx = clamp(pos.x, b.x0, b.x1);
      const cz = clamp(pos.z, b.z0, b.z1);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq >= radius * radius) continue;
      if (dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        // Inside box: push out along nearest edge
        const dLeft = Math.abs(pos.x - b.x0);
        const dRight = Math.abs(b.x1 - pos.x);
        const dTop = Math.abs(pos.z - b.z0);
        const dBot = Math.abs(b.z1 - pos.z);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) pos.x = b.x0 - radius;
        else if (m === dRight) pos.x = b.x1 + radius;
        else if (m === dTop) pos.z = b.z0 - radius;
        else pos.z = b.z1 + radius;
      }
    }
  }
  if (bounds) {
    pos.x = clamp(pos.x, bounds.x0 + radius, bounds.x1 - radius);
    pos.z = clamp(pos.z, bounds.z0 + radius, bounds.z1 - radius);
  }
}

export interface RayHitResult {
  hit: boolean;
  t: number;
  box?: BoxCol;
  nx?: number;
  nz?: number;
}

/**
 * Slab ray-vs-AABB test against all enabled BoxCol colliders.
 * ignoreSeeThrough=true ignores chain-link fences / bars (for vision & bullets).
 */
export function raycastWorld(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  boxes: BoxCol[],
  ignoreSeeThrough = true
): RayHitResult {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  let bestT = 1.0;
  let bestBox: BoxCol | undefined;
  let bestNx = 0;
  let bestNz = 0;

  for (const b of boxes) {
    if (b.off) continue;
    if (ignoreSeeThrough && b.see) continue;
    const y0 = b.y0 ?? 0;
    const y1 = b.h;

    let tmin = 0;
    let tmax = bestT;
    let nx = 0;
    let nz = 0;

    // X slab
    if (Math.abs(dx) < 1e-8) {
      if (ax < b.x0 || ax > b.x1) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (b.x0 - ax) * inv;
      let t2 = (b.x1 - ax) * inv;
      let s = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        s = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = s;
        nz = 0;
      }
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    // Y slab
    if (Math.abs(dy) < 1e-8) {
      if (ay < y0 || ay > y1) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (y0 - ay) * inv;
      let t2 = (y1 - ay) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        nz = 0;
      }
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    // Z slab
    if (Math.abs(dz) < 1e-8) {
      if (az < b.z0 || az > b.z1) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (b.z0 - az) * inv;
      let t2 = (b.z1 - az) * inv;
      let s = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        s = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        nz = s;
      }
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (tmin > 0 && tmin < bestT) {
      bestT = tmin;
      bestBox = b;
      bestNx = nx;
      bestNz = nz;
    }
  }

  return bestBox
    ? { hit: true, t: bestT, box: bestBox, nx: bestNx, nz: bestNz }
    : { hit: false, t: 1.0 };
}

export function isInsideRoom(p: V2, rooms: RoomBound[]): RoomBound | null {
  for (const r of rooms) {
    if (p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1) return r;
  }
  return null;
}

/**
 * Line of sight check including roof/ceiling occlusion so watchtower guards can NEVER
 * spot a player who has entered a roofed building.
 */
export function hasLOS(
  a: V2,
  ay: number,
  b: V2,
  by: number,
  boxes: BoxCol[],
  rooms: RoomBound[]
): boolean {
  for (const r of rooms) {
    const aUnder = a.x > r.x0 && a.x < r.x1 && a.z > r.z0 && a.z < r.z1 && ay < r.roofY;
    const bUnder = b.x > r.x0 && b.x < r.x1 && b.z > r.z0 && b.z < r.z1 && by < r.roofY;
    const aAbove = ay >= r.roofY - 0.1;
    const bAbove = by >= r.roofY - 0.1;
    if ((aUnder && bAbove) || (bUnder && aAbove)) {
      return false;
    }
  }
  const hit = raycastWorld(a.x, ay, a.z, b.x, by, b.z, boxes, true);
  return !hit.hit;
}

/**
 * Computes real illumination level (0..1) at a world point from ambient sky + active lamps.
 * Cutting the compound generator drops mains lamps and dramatically reduces guard sight range.
 */
export function computeLightLevel(
  pos: V2,
  height: number,
  lights: LightSource[],
  boxes: BoxCol[],
  rooms: RoomBound[],
  mood: 'dawn' | 'night'
): number {
  const ambientBase = mood === 'dawn' ? 0.56 : 0.18;
  const underRoof = isInsideRoom(pos, rooms) !== null;
  let lum = underRoof ? ambientBase * 0.42 : ambientBase;

  for (const l of lights) {
    if (!l.on) continue;
    const dx = pos.x - l.x;
    const dy = height - l.y;
    const dz = pos.z - l.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > l.range || d < 0.01) continue;
    if (l.spotDir && l.spotCos !== undefined) {
      const dot = (dx * l.spotDir.x + dy * l.spotDir.y + dz * l.spotDir.z) / d;
      if (dot < l.spotCos) continue;
    }
    const ray = raycastWorld(l.x, l.y, l.z, pos.x, height, pos.z, boxes, true);
    if (ray.hit && ray.t < 0.96) continue;
    const falloff = Math.pow(1 - d / l.range, 1.45);
    lum += falloff * Math.min(0.85, 0.28 + l.intensity * 0.18);
  }
  return clamp(lum, 0.05, 1);
}

const DOOR_COST: Record<NavAgentKind, { door: number; wire: number; gate: number }> = {
  guard: { door: 1.5, wire: 999, gate: 999 },
  normie: { door: 6, wire: 4, gate: 10 },
  brute: { door: 3, wire: 3, gate: 3.5 },
  crawler: { door: 2.5, wire: 1.5, gate: 5 },
  skittish: { door: 2, wire: 2.2, gate: 4 },
  kamikaze: { door: 8, wire: 6, gate: 4 },
};

/**
 * Checks if a horizontal corridor of width 2*clearance between a and b is clear of solid boxes/closed doors.
 * Used for string-pull path smoothing so agents never shave building corners.
 */
export function hasClearCorridor(
  a: V2,
  b: V2,
  clearance: number,
  boxes: BoxCol[],
  doors: DoorSim[],
  kind: NavAgentKind = 'guard'
): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return true;
  const nx = -dz / len;
  const nz = dx / len;
  const costs = DOOR_COST[kind];

  const samples = Math.max(2, Math.ceil(len / 0.45));
  const offsets = [0, clearance, -clearance];
  for (const off of offsets) {
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const px = a.x + dx * t + nx * off;
      const pz = a.z + dz * t + nz * off;
      for (const d of doors) {
        if (d.open || d.broken) continue;
        const dc = d.kind === 'wire' ? costs.wire : d.kind === 'gate' ? costs.gate : costs.door;
        if (dc >= 900 && px >= d.x0 - 0.2 && px <= d.x1 + 0.2 && pz >= d.z0 - 0.2 && pz <= d.z1 + 0.2) {
          return false;
        }
      }
      for (const box of boxes) {
        if (box.off || box.tag?.startsWith('door:')) continue;
        const y0 = box.y0 ?? 0;
        if (y0 > 1.35 || box.h < 0.3) continue;
        if (box.see && costs.wire < 900) continue;
        if (px >= box.x0 - 0.14 && px <= box.x1 + 0.14 && pz >= box.z0 - 0.14 && pz <= box.z1 + 0.14) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Tangential wall-slide movement step so guards & companions smoothly glide around corners
 * instead of getting stuck vibrating against a barrier or building edge.
 */
export function stepWithWallSlide(
  pos: V2,
  target: V2,
  moveSpeed: number,
  dt: number,
  radius: number,
  boxes: BoxCol[],
  bounds?: WorldBounds,
  yFoot = 0
): { moved: number; blocked: boolean } {
  const startX = pos.x;
  const startZ = pos.z;
  const yaw = yawToRad(pos, target);
  const stepDist = moveSpeed * dt;
  if (stepDist <= 1e-5) return { moved: 0, blocked: false };

  const p = { x: startX + Math.sin(yaw) * stepDist, z: startZ + Math.cos(yaw) * stepDist };
  resolveCircleBoxes(p, radius, boxes, bounds, yFoot);
  let moved = Math.hypot(p.x - startX, p.z - startZ);

  if (moved >= stepDist * 0.42) {
    pos.x = p.x;
    pos.z = p.z;
    return { moved, blocked: false };
  }

  // Direct motion was blocked by a corner or edge — try tangential ±62° slide vectors
  let bestP = p;
  let bestScore = -1e9;
  const baseGoalDist = dist2({ x: startX, z: startZ }, target);

  for (const angOff of [1.08, -1.08, 1.48, -1.48]) {
    const sy = yaw + angOff;
    const cand = { x: startX + Math.sin(sy) * stepDist, z: startZ + Math.cos(sy) * stepDist };
    resolveCircleBoxes(cand, radius, boxes, bounds, yFoot);
    const cMoved = Math.hypot(cand.x - startX, cand.z - startZ);
    if (cMoved < stepDist * 0.3) continue;
    const progress = baseGoalDist - dist2(cand, target);
    const score = cMoved * 0.8 + progress * 1.1;
    if (score > bestScore) {
      bestScore = score;
      bestP = cand;
      moved = cMoved;
    }
  }

  pos.x = bestP.x;
  pos.z = bestP.z;
  return { moved, blocked: moved < stepDist * 0.35 };
}

/**
 * Corner-safe 1.0m-cell grid A* pathfinder with:
 * - 0.56m obstacle inflation pad
 * - Strict no-diagonal-corner-cutting (both cardinal neighbors must be walkable)
 * - Nearest-walkable-cell projection for start/goal flush against walls
 * - Line-of-sight corridor string-pulling to eliminate staircase zig-zags
 */
export function findPath(
  from: V2,
  to: V2,
  boxes: BoxCol[],
  doors: DoorSim[],
  bounds: WorldBounds,
  kind: NavAgentKind = 'guard',
  cell = 1.0
): V2[] {
  const cols = Math.ceil((bounds.x1 - bounds.x0) / cell);
  const rows = Math.ceil((bounds.z1 - bounds.z0) / cell);
  if (cols <= 0 || rows <= 0) return [{ x: to.x, z: to.z }];

  // Fast direct-line shortcut if the corridor is completely unobstructed
  if (dist2(from, to) < 28 && hasClearCorridor(from, to, 0.48, boxes, doors, kind)) {
    return [{ x: to.x, z: to.z }];
  }

  const toIdx = (x: number, z: number): [number, number] => [
    clamp(Math.floor((x - bounds.x0) / cell), 0, cols - 1) | 0,
    clamp(Math.floor((z - bounds.z0) / cell), 0, rows - 1) | 0,
  ];
  const toWorld = (ix: number, iz: number): V2 => ({
    x: bounds.x0 + (ix + 0.5) * cell,
    z: bounds.z0 + (iz + 0.5) * cell,
  });

  const key = (ix: number, iz: number) => iz * cols + ix;
  const costs = DOOR_COST[kind];
  const total = cols * rows;
  const costCache = new Float32Array(total);
  costCache.fill(-1);

  const cellCost = (ix: number, iz: number): number => {
    if (ix < 0 || ix >= cols || iz < 0 || iz >= rows) return Infinity;
    const k = key(ix, iz);
    if (costCache[k] >= 0) return costCache[k];
    const p = toWorld(ix, iz);
    const pad = 0.56;
    let res = 1;
    for (const d of doors) {
      if (d.open || d.broken) continue;
      if (p.x >= d.x0 - pad && p.x <= d.x1 + pad && p.z >= d.z0 - pad && p.z <= d.z1 + pad) {
        res = Math.max(res, d.kind === 'wire' ? costs.wire : d.kind === 'gate' ? costs.gate : costs.door);
      }
    }
    if (res < 900) {
      for (const b of boxes) {
        if (b.off || b.tag?.startsWith('door:')) continue;
        const y0 = b.y0 ?? 0;
        if (y0 > 1.35 || b.h < 0.3) continue; // Overhead lintels don't block ground walking
        if (p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.z >= b.z0 - pad && p.z <= b.z1 + pad) {
          res = Math.max(res, b.see ? costs.wire : Infinity);
          if (!Number.isFinite(res)) break;
        }
      }
    }
    costCache[k] = res;
    return res;
  };

  // Project start/goal onto nearest walkable cell if flush against an obstacle
  const findNearestOpen = (ix: number, iz: number): [number, number] => {
    if (cellCost(ix, iz) < 900) return [ix, iz];
    for (let r = 1; r <= 3; r++) {
      let best: [number, number] | null = null;
      let bestD = 1e9;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = ix + dx;
          const nz = iz + dz;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
          if (cellCost(nx, nz) < 900) {
            const d = dx * dx + dz * dz;
            if (d < bestD) {
              bestD = d;
              best = [nx, nz];
            }
          }
        }
      }
      if (best) return best;
    }
    return [ix, iz];
  };

  const [rawSx, rawSz] = toIdx(from.x, from.z);
  const [rawGx, rawGz] = toIdx(to.x, to.z);
  const [sx, sz] = findNearestOpen(rawSx, rawSz);
  const [gx, gz] = findNearestOpen(rawGx, rawGz);
  if (sx === gx && sz === gz) return [{ x: to.x, z: to.z }];

  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const came = new Int32Array(total);
  came.fill(-1);
  const closed = new Uint8Array(total);

  const startK = key(sx, sz);
  const goalK = key(gx, gz);
  gScore[startK] = 0;

  const open: Array<{ k: number; ix: number; iz: number; f: number }> = [
    { k: startK, ix: sx, iz: sz, f: Math.hypot(gx - sx, gz - sz) },
  ];

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
    [1, -1, 1.414],
    [-1, -1, 1.414],
  ] as const;

  let bestNode = startK;
  let bestGoalDist = Math.hypot(gx - sx, gz - sz);
  let iters = 0;

  while (open.length > 0 && iters++ < 2600) {
    let minIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[minIdx].f) minIdx = i;
    }
    const cur = open.splice(minIdx, 1)[0];
    if (closed[cur.k]) continue;
    closed[cur.k] = 1;

    const hd = Math.hypot(gx - cur.ix, gz - cur.iz);
    if (hd < bestGoalDist) {
      bestGoalDist = hd;
      bestNode = cur.k;
    }
    if (cur.k === goalK) {
      bestNode = goalK;
      break;
    }

    for (const [ox, oz, stepCost] of dirs) {
      const nx = cur.ix + ox;
      const nz = cur.iz + oz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nk = key(nx, nz);
      if (closed[nk]) continue;
      const c = nk === goalK ? 1 : cellCost(nx, nz);
      if (!Number.isFinite(c) || c >= 900) continue;

      // STRICT NO-DIAGONAL-CORNER-CUTTING: both orthogonal neighbors must be clear!
      if (ox !== 0 && oz !== 0) {
        const c1 = cellCost(cur.ix + ox, cur.iz);
        const c2 = cellCost(cur.ix, cur.iz + oz);
        if (!Number.isFinite(c1) || c1 >= 900 || !Number.isFinite(c2) || c2 >= 900) continue;
      }

      const tentative = gScore[cur.k] + stepCost * c;
      if (tentative < gScore[nk]) {
        gScore[nk] = tentative;
        came[nk] = cur.k;
        open.push({ k: nk, ix: nx, iz: nz, f: tentative + Math.hypot(gx - nx, gz - nz) });
      }
    }
  }

  const raw: V2[] = [];
  let node = bestNode;
  while (node !== -1 && node !== startK) {
    const ix = node % cols;
    const iz = Math.floor(node / cols);
    raw.push(toWorld(ix, iz));
    node = came[node];
  }
  raw.reverse();
  if (bestNode === goalK && raw.length > 0 && cellCost(rawGx, rawGz) < 900) {
    raw[raw.length - 1] = { x: to.x, z: to.z };
  } else if (raw.length === 0) {
    raw.push(bestNode === goalK ? { x: to.x, z: to.z } : toWorld(gx, gz));
  }

  // Corridor string-pull smoothing: keep only essential corner waypoints
  if (raw.length <= 2) return raw;
  const smoothed: V2[] = [];
  let anchor: V2 = from;
  let i = 0;
  while (i < raw.length) {
    let farthest = i;
    const maxLook = Math.min(raw.length - 1, i + 10);
    for (let j = maxLook; j > i; j--) {
      if (hasClearCorridor(anchor, raw[j], 0.46, boxes, doors, kind)) {
        farthest = j;
        break;
      }
    }
    smoothed.push(raw[farthest]);
    anchor = raw[farthest];
    i = farthest + 1;
  }
  return smoothed;
}
