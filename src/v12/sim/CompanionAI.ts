import {
  dist2,
  findPath,
  stepWithWallSlide,
  yawToRad,
  type BoxCol,
  type DoorSim,
  type V2,
  type WorldBounds,
} from './NavWorld';
import type { GuardSim } from './GuardAI';

export type HeroClassId = 'normie' | 'brute' | 'crawler' | 'skittish' | 'kamikaze';

export interface HeroRoleStats {
  name: string;
  look: 'zsoldier' | 'zbrute' | 'zmedic' | 'znurse' | 'zciv';
  portrait: string;
  maxHp: number;
  speed: number;
  damage: number;
  noiseRadius: number;
  quiet: boolean;
  canBreakWire: boolean;
  canUseCulvert: boolean;
  sabotageSpeed: number;
  blastRadius: number;
}

export const HERO_ROLE_STATS: Record<HeroClassId, HeroRoleStats> = {
  normie: {
    name: 'HOUND',
    look: 'zsoldier',
    portrait: './a/h/biter.webp',
    maxHp: 5,
    speed: 4.3,
    damage: 2.2,
    noiseRadius: 12,
    quiet: false,
    canBreakWire: false,
    canUseCulvert: false,
    sabotageSpeed: 1.0,
    blastRadius: 0,
  },
  brute: {
    name: 'BRUCE',
    look: 'zbrute',
    portrait: './a/h/brute.webp',
    maxHp: 14,
    speed: 3.1,
    damage: 4.0,
    noiseRadius: 34,
    quiet: false,
    canBreakWire: true,
    canUseCulvert: false,
    sabotageSpeed: 1.2,
    blastRadius: 0,
  },
  crawler: {
    name: 'VENT',
    look: 'zmedic',
    portrait: './a/h/crawler.webp',
    maxHp: 3.5,
    speed: 2.8,
    damage: 2.5,
    noiseRadius: 5,
    quiet: true,
    canBreakWire: false,
    canUseCulvert: true,
    sabotageSpeed: 1.2,
    blastRadius: 0,
  },
  skittish: {
    name: 'TWITCH',
    look: 'znurse',
    portrait: './a/h/sneak.webp',
    maxHp: 3.2,
    speed: 4.6,
    damage: 1.2,
    noiseRadius: 6,
    quiet: true,
    canBreakWire: false,
    canUseCulvert: false,
    sabotageSpeed: 2.2,
    blastRadius: 0,
  },
  kamikaze: {
    name: 'FUSE',
    look: 'zciv',
    portrait: './a/h/bloater.webp',
    maxHp: 6.0,
    speed: 3.8,
    damage: 8.0,
    noiseRadius: 45,
    quiet: false,
    canBreakWire: true,
    canUseCulvert: false,
    sabotageSpeed: 1.8,
    blastRadius: 6.5,
  },
};

export type CompanionJob =
  | 'follow'
  | 'wait_wire'
  | 'go'
  | 'sync_ready'
  | 'sabotage'
  | 'attack'
  | 'down';

export type OrderTargetKind = 'guard' | 'gear' | 'door' | 'point';

export interface OrderTarget {
  kind: OrderTargetKind;
  id?: string;
  label: string;
  pos: V2;
  /** Optional culvert entry used by Vent (crawler) */
  culvertEntry?: V2;
  /** If true and target is an unaware guard, hold 2.2m behind until Cole strikes (Sync Takedown!) */
  syncMode?: boolean;
}

export interface CompanionEnv {
  boxes: BoxCol[];
  doors: DoorSim[];
  bounds: WorldBounds;
  guards: GuardSim[];
  onRally: (comp: CompanionSim, pos: V2, radius: number) => void;
  onGearTripped: (comp: CompanionSim, gearId: string, pos: V2) => void;
  onDoorSmashed: (comp: CompanionSim, door: DoorSim) => void;
  onBlast: (comp: CompanionSim, pos: V2, radius: number, dmg: number) => void;
  onSyncStrike: (comp: CompanionSim, guard: GuardSim) => void;
  onCallout: (comp: CompanionSim, msg: string) => void;
}

export class CompanionSim {
  public readonly slot: 1 | 2;
  public readonly cls: HeroClassId;
  public readonly stats: HeroRoleStats;
  public readonly rank: number;
  public x: number;
  public z: number;
  public yawRad: number;
  public hp: number;
  public maxHp: number;
  public job: CompanionJob = 'follow';
  public order: OrderTarget | null = null;
  public animState: 'idle' | 'walk' | 'run' | 'attack' | 'use' | 'die' = 'idle';
  public animSeq = 0;
  public speed = 0;
  public pulseHighlightTimer = 0;
  public syncArmed = false;

  private path: V2[] = [];
  private pathIdx = 0;
  private pathGoal: V2 | null = null;
  private repathTimer = 0;
  private stuckTimer = 0;
  private stuckAnchor: V2;
  private workTimer = 0;
  private attackCooldown = 0;
  private usedCulvert = false;
  private boomed = false;

  constructor(slot: 1 | 2, cls: HeroClassId, start: V2, yawRad = Math.PI, rank = 1) {
    this.slot = slot;
    this.cls = cls;
    this.rank = Math.max(1, rank);
    const base = HERO_ROLE_STATS[cls];
    const hpMult = 1 + (this.rank - 1) * 0.2;
    const spdMult = 1 + (this.rank - 1) * 0.1;
    const dmgMult = 1 + (this.rank - 1) * 0.22;
    this.stats = {
      ...base,
      maxHp: Number((base.maxHp * hpMult).toFixed(1)),
      speed: Number((base.speed * spdMult).toFixed(2)),
      damage: Number((base.damage * dmgMult).toFixed(2)),
      sabotageSpeed: Number((base.sabotageSpeed * spdMult).toFixed(2)),
    };
    this.x = start.x;
    this.z = start.z;
    this.yawRad = yawRad;
    this.maxHp = this.stats.maxHp;
    this.hp = this.maxHp;
    this.stuckAnchor = { x: start.x, z: start.z };
  }

  public get alive(): boolean {
    return this.job !== 'down' && !this.boomed;
  }

  public get quiet(): boolean {
    return this.stats.quiet;
  }

  public get tauntRange(): number {
    return this.cls === 'brute' ? 18 : this.cls === 'normie' ? 6 : 0;
  }

  public get statusTag(): string {
    if (!this.alive) return 'DOWN';
    if (this.job === 'sync_ready' && this.syncArmed) return 'SYNC';
    if (this.job === 'wait_wire') return 'WAIT';
    if (this.job === 'go' || this.job === 'sabotage') return 'GO';
    if (this.job === 'attack') return 'ENG';
    return 'HOLD';
  }

  public orderTarget(target: OrderTarget, env: CompanionEnv): void {
    if (!this.alive) return;
    this.order = { ...target };
    this.job = 'go';
    this.syncArmed = false;
    this.workTimer = 0;
    this.usedCulvert = false;
    const dest = this.cls === 'crawler' && target.culvertEntry ? target.culvertEntry : target.pos;
    this.goTo(dest, env, true);
  }

  public recall(): void {
    if (!this.alive) return;
    this.order = null;
    this.job = 'follow';
    this.syncArmed = false;
    this.path = [];
  }

  public hurt(dmg: number, _fromId: string): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0) {
      this.job = 'down';
      this.syncArmed = false;
      this.speed = 0;
      this.animState = 'die';
      this.animSeq++;
    }
  }

  /** Triggered on the exact beat Cole shoots or starts a neck-bite. */
  public executeSyncStrike(env: CompanionEnv): boolean {
    if (!this.alive || this.job !== 'sync_ready' || !this.order?.id) return false;
    const guard = env.guards.find((g) => g.id === this.order!.id);
    if (!guard || !guard.alive) {
      this.recall();
      return false;
    }
    // Close final 2.2m gap and eliminate paired guard silently on the same beat
    this.x = guard.x - Math.sin(guard.facingYaw) * 0.75;
    this.z = guard.z - Math.cos(guard.facingYaw) * 0.75;
    this.yawRad = yawToRad(this, guard);
    this.animState = 'attack';
    this.animSeq++;
    guard.hurt(99, this, true);
    env.onSyncStrike(this, guard);
    this.syncArmed = false;
    this.order = null;
    this.job = 'follow';
    return true;
  }

  public goTo(dest: V2, env: CompanionEnv, force = false): void {
    if (!force && this.path.length > 0 && this.repathTimer > 0) return;
    this.pathGoal = { x: dest.x, z: dest.z };
    this.path = findPath(
      this,
      dest,
      env.boxes,
      env.doors,
      env.bounds,
      this.cls
    );
    this.pathIdx = 0;
    this.repathTimer = 1.0;
    this.stuckTimer = 0;
    this.stuckAnchor = { x: this.x, z: this.z };
  }

  private stepPath(moveSpeed: number, dt: number, env: CompanionEnv): boolean {
    if (this.path.length === 0 || this.pathIdx >= this.path.length) {
      this.speed = 0;
      return true;
    }
    const wp = this.path[this.pathIdx];
    if (dist2(this, wp) < 0.55) {
      this.pathIdx++;
      if (this.pathIdx >= this.path.length) {
        this.speed = 0;
        return true;
      }
    }
    const tgt = this.path[this.pathIdx];
    const yaw = yawToRad(this, tgt);
    this.yawRad = yaw;
    this.speed = moveSpeed;

    const p: V2 = { x: this.x, z: this.z };
    const res = stepWithWallSlide(p, tgt, moveSpeed, dt, 0.28, env.boxes, env.bounds, 0);
    this.x = p.x;
    this.z = p.z;

    this.stuckTimer += dt;
    if (this.stuckTimer >= 0.42) {
      const net = dist2(this, this.stuckAnchor);
      this.stuckAnchor = { x: this.x, z: this.z };
      this.stuckTimer = 0;
      if (net < 0.16 || res.blocked) {
        if (this.pathIdx + 1 < this.path.length && dist2(this, this.path[this.pathIdx]) < 1.45) {
          this.pathIdx++;
        } else if (this.pathGoal) {
          this.path = findPath(this, this.pathGoal, env.boxes, env.doors, env.bounds, this.cls);
          this.pathIdx = 0;
          this.repathTimer = 0.7;
        }
      }
    }
    return false;
  }

  public update(
    dt: number,
    playerPos: V2,
    playerYawRad: number,
    playerNearDanger: boolean,
    env: CompanionEnv
  ): void {
    if (this.pulseHighlightTimer > 0) this.pulseHighlightTimer = Math.max(0, this.pulseHighlightTimer - dt);
    if (!this.alive) return;
    if (this.repathTimer > 0) this.repathTimer -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    // Follow player along Valley Road; automatically hold outside wire when player enters danger crouched
    if (this.job === 'follow' || this.job === 'wait_wire') {
      if (playerNearDanger) {
        this.job = 'wait_wire';
        this.speed = 0;
        this.path = [];
        this.animState = 'idle';
        this.yawRad = yawToRad(this, playerPos);
        return;
      }
      this.job = 'follow';
      const side = this.slot === 1 ? -1.8 : 1.8;
      const rearDist = 3.2;
      const followPt: V2 = {
        x: playerPos.x - Math.sin(playerYawRad) * rearDist + Math.cos(playerYawRad) * side,
        z: playerPos.z - Math.cos(playerYawRad) * rearDist - Math.sin(playerYawRad) * side,
      };
      const d = dist2(this, followPt);
      if (d > 1.2) {
        if (this.path.length === 0 || this.repathTimer <= 0) this.goTo(followPt, env, true);
        this.stepPath(d > 5.5 ? this.stats.speed : Math.min(this.stats.speed, 2.8), dt, env);
        this.animState = this.speed > 2.2 ? 'run' : 'walk';
      } else {
        this.speed = 0;
        this.animState = 'idle';
        this.yawRad = playerYawRad;
      }
      return;
    }

    const order = this.order;
    if (!order) {
      this.job = 'follow';
      return;
    }

    // Track moving guard target
    if (order.kind === 'guard' && order.id) {
      const guard = env.guards.find((g) => g.id === order.id);
      if (!guard || !guard.alive) {
        this.recall();
        return;
      }
      order.pos = { x: guard.x, z: guard.z };
      const behindPos: V2 = {
        x: guard.x - Math.sin(guard.facingYaw) * 2.2,
        z: guard.z - Math.cos(guard.facingYaw) * 2.2,
      };
      const d = dist2(this, order.syncMode ? behindPos : guard);

      // Sync Ready posture: stalk right behind target and WAIT for Cole's shot or bite!
      if (order.syncMode) {
        if (d <= 2.35) {
          this.job = 'sync_ready';
          this.syncArmed = true;
          this.speed = 0;
          this.path = [];
          this.yawRad = yawToRad(this, guard);
          this.animState = 'idle';
          return;
        }
        this.goTo(behindPos, env);
        this.stepPath(this.stats.speed * 0.9, dt, env);
        this.animState = this.speed > 2.2 ? 'run' : 'walk';
        return;
      }

      // Direct attack
      if (d <= 1.65) {
        this.job = 'attack';
        this.speed = 0;
        this.yawRad = yawToRad(this, guard);
        if (this.cls === 'kamikaze') {
          this.boomed = true;
          env.onBlast(this, { x: this.x, z: this.z }, this.stats.blastRadius, this.stats.damage);
          env.onRally(this, { x: this.x, z: this.z }, this.stats.noiseRadius);
          this.job = 'down';
          return;
        }
        if (this.attackCooldown <= 0) {
          this.attackCooldown = 0.95;
          this.animState = 'attack';
          this.animSeq++;
          guard.hurt(this.stats.damage, this, this.cls === 'brute');
          if (!this.quiet) {
            env.onRally(this, { x: this.x, z: this.z }, this.stats.noiseRadius);
          }
        }
        return;
      }
      this.goTo(order.pos, env);
      this.stepPath(this.stats.speed, dt, env);
      this.animState = this.speed > 2.2 ? 'run' : 'walk';
      return;
    }

    // Vent culvert shortcut
    if (this.cls === 'crawler' && order.culvertEntry && !this.usedCulvert) {
      if (dist2(this, order.culvertEntry) <= 1.6) {
        this.usedCulvert = true;
        this.x = order.pos.x;
        this.z = order.pos.z;
        this.path = [];
        env.onCallout(this, 'Vent slipped through the drainage culvert.');
      } else {
        this.goTo(order.culvertEntry, env);
        this.stepPath(this.stats.speed, dt, env);
        this.animState = 'walk';
        return;
      }
    }

    // Breach destructible door / weak fence panel
    if (order.kind === 'door' && order.id) {
      const door = env.doors.find((d) => d.id === order.id);
      if (!door || door.broken || door.open) {
        this.order = null;
        this.job = 'follow';
        return;
      }
      const d = dist2(this, door.mid);
      if (d <= 2.35) {
        this.speed = 0;
        this.yawRad = yawToRad(this, door.mid);
        if (this.cls === 'kamikaze') {
          this.boomed = true;
          door.broken = true;
          door.open = true;
          door.box.off = true;
          env.onDoorSmashed(this, door);
          env.onBlast(this, door.mid, this.stats.blastRadius, this.stats.damage);
          env.onRally(this, door.mid, this.stats.noiseRadius);
          this.job = 'down';
          return;
        }
        this.workTimer += dt;
        this.animState = this.cls === 'brute' ? 'attack' : 'use';
        if (this.cls === 'brute' && this.workTimer >= 0.9) {
          this.workTimer = 0;
          this.animSeq++;
          door.hp -= 1;
          env.onRally(this, door.mid, this.stats.noiseRadius);
          if (door.hp <= 0) {
            door.broken = true;
            door.open = true;
            door.box.off = true;
            env.onDoorSmashed(this, door);
            this.order = null;
            this.job = 'follow';
          }
        } else if (this.cls !== 'brute' && this.workTimer >= 1.6) {
          door.open = true;
          door.box.off = true;
          env.onDoorSmashed(this, door);
          this.order = null;
          this.job = 'follow';
        }
        return;
      }
      this.goTo(door.mid, env);
      this.stepPath(this.stats.speed, dt, env);
      this.animState = this.speed > 2.2 ? 'run' : 'walk';
      return;
    }

    // Sabotage gear (generator / alarm / car_alarm / cage)
    if (order.kind === 'gear' && order.id) {
      const d = dist2(this, order.pos);
      if (d <= 2.15) {
        this.job = 'sabotage';
        this.speed = 0;
        this.yawRad = yawToRad(this, order.pos);
        this.animState = this.cls === 'brute' || this.cls === 'kamikaze' ? 'attack' : 'use';
        this.workTimer += dt * this.stats.sabotageSpeed;
        if (this.workTimer >= 2.1) {
          env.onGearTripped(this, order.id, order.pos);
          this.order = null;
          this.job = 'follow';
        }
        return;
      }
      this.goTo(order.pos, env);
      this.stepPath(this.stats.speed, dt, env);
      this.animState = this.speed > 2.2 ? 'run' : 'walk';
      return;
    }

    // Go to point & hold
    const d = dist2(this, order.pos);
    if (d <= 1.2) {
      this.speed = 0;
      this.path = [];
      this.animState = 'idle';
      return;
    }
    this.goTo(order.pos, env);
    this.stepPath(this.stats.speed, dt, env);
    this.animState = this.speed > 2.2 ? 'run' : 'walk';
  }
}
