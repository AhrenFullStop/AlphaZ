import type { ObstacleDef, Vec2, ZombieClass } from '../types';

export interface NavObstacleState {
  def: ObstacleDef;
  destroyed: boolean;
  isOpen: boolean;
}

export type NavAgentType = 'human' | ZombieClass;

const CELL_SIZE = 1.0;

/**
 * Fast 2D A* Navigation Grid for ALPHA Z.
 * Eliminates zombies or guards getting stuck on walls, fences, buildings, or crates!
 * Supports class-specific traversal:
 * - 'crawler': passes freely through `vent` and `fence_chainlink` gaps!
 * - 'brute': treats `wall_wood_weak` as walkable-at-higher-cost so Brutes route straight to weak walls to smash them!
 * - 'normie' & 'human': route cleanly through open doorways, open gates, and around all solid cover.
 */
export class NavGrid {
  private readonly cols: number;
  private readonly rows: number;
  private readonly originX: number;
  private readonly originZ: number;
  private readonly obstacles: NavObstacleState[];

  // Cost grids: 0 = blocked, 1 = open, 2+ = traversal cost (e.g. Brute wall-smash)
  private normieGrid: Uint8Array;
  private crawlerGrid: Uint8Array;
  private bruteGrid: Uint8Array;
  private dirty = true;

  constructor(mapWidth: number, mapDepth: number, obstacles: NavObstacleState[]) {
    this.cols = Math.ceil(mapWidth / CELL_SIZE) + 4;
    this.rows = Math.ceil(mapDepth / CELL_SIZE) + 4;
    this.originX = -(this.cols * CELL_SIZE) / 2;
    this.originZ = -(this.rows * CELL_SIZE) / 2;
    this.obstacles = obstacles;

    const total = this.cols * this.rows;
    this.normieGrid = new Uint8Array(total);
    this.crawlerGrid = new Uint8Array(total);
    this.bruteGrid = new Uint8Array(total);
    this.rebuild();
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public rebuild(): void {
    this.dirty = false;
    this.normieGrid.fill(1);
    this.crawlerGrid.fill(1);
    this.bruteGrid.fill(1);

    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      const k = obs.def.kind;

      // Non-blocking decorative / interactive items
      if (k === 'ladder' || k === 'alarm_post' || k === 'supply_cache' || k === 'oil_slick') continue;
      if (k === 'gate' && obs.isOpen) continue;

      // Slight padding so agents clear corners smoothly without snagging
      const pad =
        k === 'lamp_pole'
          ? 0.15
          : k === 'wall_concrete' || k === 'wall_wood_weak' || k === 'fence_chainlink' || k === 'gate'
            ? 0.35
            : 0.28;
      const minX = obs.def.x - (k === 'lamp_pole' ? 0.35 : obs.def.w / 2) - pad;
      const maxX = obs.def.x + (k === 'lamp_pole' ? 0.35 : obs.def.w / 2) + pad;
      const minZ = obs.def.z - (k === 'lamp_pole' ? 0.35 : obs.def.d / 2) - pad;
      const maxZ = obs.def.z + (k === 'lamp_pole' ? 0.35 : obs.def.d / 2) + pad;

      const c0 = Math.max(0, Math.floor((minX - this.originX) / CELL_SIZE));
      const c1 = Math.min(this.cols - 1, Math.floor((maxX - this.originX) / CELL_SIZE));
      const r0 = Math.max(0, Math.floor((minZ - this.originZ) / CELL_SIZE));
      const r1 = Math.min(this.rows - 1, Math.floor((maxZ - this.originZ) / CELL_SIZE));

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = r * this.cols + c;
          if (k === 'vent') {
            // Only legless Crawlers pass through vents
            this.normieGrid[idx] = 0;
            this.bruteGrid[idx] = 0;
            // crawlerGrid stays open (1)
          } else if (k === 'fence_chainlink') {
            this.normieGrid[idx] = 0;
            this.bruteGrid[idx] = 0;
            // Legless Crawlers can slip under chainlink gaps at slight extra cost
            if (this.crawlerGrid[idx] !== 0) this.crawlerGrid[idx] = 2;
          } else if (k === 'wall_wood_weak') {
            this.normieGrid[idx] = 0;
            this.crawlerGrid[idx] = 0;
            // Brutes can path right through weak wood walls (cost 3 so they smash them cleanly!)
            if (this.bruteGrid[idx] !== 0) this.bruteGrid[idx] = 3;
          } else {
            this.normieGrid[idx] = 0;
            this.crawlerGrid[idx] = 0;
            this.bruteGrid[idx] = 0;
          }
        }
      }
    }
  }

  private getGrid(agent: NavAgentType): Uint8Array {
    if (this.dirty) this.rebuild();
    if (agent === 'crawler') return this.crawlerGrid;
    if (agent === 'brute') return this.bruteGrid;
    return this.normieGrid;
  }

  private worldToCell(x: number, z: number): { c: number; r: number } {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.originX) / CELL_SIZE)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.originZ) / CELL_SIZE)));
    return { c, r };
  }

  private cellToWorld(c: number, r: number): Vec2 {
    return {
      x: this.originX + (c + 0.5) * CELL_SIZE,
      z: this.originZ + (r + 0.5) * CELL_SIZE,
    };
  }

  private findNearestWalkable(grid: Uint8Array, c: number, r: number, maxRad = 5): { c: number; r: number } {
    if (grid[r * this.cols + c] > 0) return { c, r };
    for (let rad = 1; rad <= maxRad; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          if (grid[nr * this.cols + nc] > 0) return { c: nc, r: nr };
        }
      }
    }
    return { c, r };
  }

  /**
   * Computes a smooth waypoint path from `start` to `goal` using 8-directional A*.
   * Returns simplified world waypoints (excluding start) so agents glide smoothly around walls & through doorways.
   */
  public findPath(start: Vec2, goal: Vec2, agent: NavAgentType): Vec2[] {
    const grid = this.getGrid(agent);
    const sRaw = this.worldToCell(start.x, start.z);
    const gRaw = this.worldToCell(goal.x, goal.z);
    const s = this.findNearestWalkable(grid, sRaw.c, sRaw.r);
    const g = this.findNearestWalkable(grid, gRaw.c, gRaw.r);

    const startIdx = s.r * this.cols + s.c;
    const goalIdx = g.r * this.cols + g.c;
    if (startIdx === goalIdx) return [goal];

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total);
    gScore.fill(1e9);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);

    // Compact binary min-heap for fast mobile A* (< 0.4ms per query)
    const openIdx: number[] = [startIdx];
    const openF: number[] = [0];
    gScore[startIdx] = 0;

    const pushHeap = (idx: number, f: number): void => {
      openIdx.push(idx);
      openF.push(f);
      let i = openIdx.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (openF[p] <= openF[i]) break;
        const ti = openIdx[p];
        openIdx[p] = openIdx[i];
        openIdx[i] = ti;
        const tf = openF[p];
        openF[p] = openF[i];
        openF[i] = tf;
        i = p;
      }
    };

    const popHeap = (): number => {
      const top = openIdx[0];
      const lastI = openIdx.pop()!;
      const lastF = openF.pop()!;
      if (openIdx.length > 0) {
        openIdx[0] = lastI;
        openF[0] = lastF;
        let i = 0;
        const n = openIdx.length;
        while (true) {
          let sm = i;
          const l = 2 * i + 1;
          const r = 2 * i + 2;
          if (l < n && openF[l] < openF[sm]) sm = l;
          if (r < n && openF[r] < openF[sm]) sm = r;
          if (sm === i) break;
          const ti = openIdx[sm];
          openIdx[sm] = openIdx[i];
          openIdx[i] = ti;
          const tf = openF[sm];
          openF[sm] = openF[i];
          openF[i] = tf;
          i = sm;
        }
      }
      return top;
    };

    const DIRS = [
      [1, 0, 1.0],
      [-1, 0, 1.0],
      [0, 1, 1.0],
      [0, -1, 1.0],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ];

    let iterations = 0;
    let bestClosestIdx = startIdx;
    let bestClosestDist = Math.hypot(g.c - s.c, g.r - s.r);

    while (openIdx.length > 0 && iterations < 1800) {
      iterations++;
      const cur = popHeap();
      if (closed[cur]) continue;
      closed[cur] = 1;

      if (cur === goalIdx) {
        bestClosestIdx = goalIdx;
        break;
      }

      const cr = Math.floor(cur / this.cols);
      const cc = cur - cr * this.cols;
      const distGoal = Math.hypot(g.c - cc, g.r - cr);
      if (distGoal < bestClosestDist) {
        bestClosestDist = distGoal;
        bestClosestIdx = cur;
      }

      const curG = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const dc = DIRS[d][0];
        const dr = DIRS[d][1];
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;
        const cellCost = grid[nIdx];
        if (cellCost === 0) continue;

        // Prevent diagonal corner-cutting across blocked walls
        if (dc !== 0 && dr !== 0) {
          if (grid[cr * this.cols + nc] === 0 || grid[nr * this.cols + cc] === 0) continue;
        }

        const tentativeG = curG + DIRS[d][2] * cellCost;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = cur;
          gScore[nIdx] = tentativeG;
          const h = Math.hypot(g.c - nc, g.r - nr);
          pushHeap(nIdx, tentativeG + h);
        }
      }
    }

    // Reconstruct raw cell path
    const raw: Vec2[] = [];
    let cur = bestClosestIdx;
    while (cur !== -1 && cur !== startIdx) {
      const r = Math.floor(cur / this.cols);
      const c = cur - r * this.cols;
      raw.push(this.cellToWorld(c, r));
      cur = cameFrom[cur];
    }
    raw.reverse();

    if (raw.length === 0) return [goal];

    // Replace last cell with exact goal coordinate if we reached goal
    if (bestClosestIdx === goalIdx) {
      raw[raw.length - 1] = { x: goal.x, z: goal.z };
    }

    // Thin out collinear waypoints so agents glide smoothly
    const smooth: Vec2[] = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      const prev = smooth[smooth.length - 1];
      const curr = raw[i];
      const next = raw[i + 1];
      const dx1 = curr.x - prev.x;
      const dz1 = curr.z - prev.z;
      const dx2 = next.x - curr.x;
      const dz2 = next.z - curr.z;
      const cross = Math.abs(dx1 * dz2 - dz1 * dx2);
      if (cross > 0.08 || Math.hypot(dx1, dz1) > 4.0) {
        smooth.push(curr);
      }
    }
    if (raw.length > 1) {
      smooth.push(raw[raw.length - 1]);
    }
    return smooth;
  }
}
