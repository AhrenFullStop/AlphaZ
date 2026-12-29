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
 * Fast 1.5m-cell grid A* pathfinder with role-specific traversal costs for doors, gates, and wire.
 */
export function findPath(
  from: V2,
  to: V2,
  boxes: BoxCol[],
  doors: DoorSim[],
  bounds: WorldBounds,
  kind: NavAgentKind = 'guard',
  cell = 1.6
): V2[] {
  const cols = Math.ceil((bounds.x1 - bounds.x0) / cell);
  const rows = Math.ceil((bounds.z1 - bounds.z0) / cell);
  if (cols <= 0 || rows <= 0) return [to];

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

  const cellCost = (ix: number, iz: number): number => {
    const p = toWorld(ix, iz);
    const pad = 0.36;
    for (const d of doors) {
      if (d.open || d.broken) continue;
      if (p.x >= d.x0 - pad && p.x <= d.x1 + pad && p.z >= d.z0 - pad && p.z <= d.z1 + pad) {
        return d.kind === 'wire' ? costs.wire : d.kind === 'gate' ? costs.gate : costs.door;
      }
    }
    for (const b of boxes) {
      if (b.off) continue;
      if (b.tag?.startsWith('door:')) continue;
      if (p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.z >= b.z0 - pad && p.z <= b.z1 + pad) {
        return b.see ? costs.wire : Infinity;
      }
    }
    return 1;
  };

  const [sx, sz] = toIdx(from.x, from.z);
  const [gx, gz] = toIdx(to.x, to.z);
  if (sx === gx && sz === gz) return [{ x: to.x, z: to.z }];

  const total = cols * rows;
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

  while (open.length > 0 && iters++ < 1400) {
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
      const tentative = gScore[cur.k] + stepCost * c;
      if (tentative < gScore[nk]) {
        gScore[nk] = tentative;
        came[nk] = cur.k;
        open.push({ k: nk, ix: nx, iz: nz, f: tentative + Math.hypot(gx - nx, gz - nz) });
      }
    }
  }

  const out: V2[] = [];
  let node = bestNode;
  while (node !== -1 && node !== startK) {
    const ix = node % cols;
    const iz = Math.floor(node / cols);
    out.push(toWorld(ix, iz));
    node = came[node];
  }
  out.reverse();
  if (bestNode === goalK && out.length > 0) {
    out[out.length - 1] = { x: to.x, z: to.z };
  } else if (out.length === 0) {
    out.push({ x: to.x, z: to.z });
  }
  return out;
}
