import {
  angleDiffRad,
  clamp,
  dist2,
  findPath,
  hasLOS,
  lerp,
  stepWithWallSlide,
  yawToRad,
  type BoxCol,
  type DoorSim,
  type RoomBound,
  type V2,
  type WorldBounds,
} from './NavWorld';
import type { PlayerStance } from './CombatRules';

export type GuardRole = 'guard' | 'heavy' | 'tower' | 'commander';
export type GuardState = 'patrol' | 'sus' | 'search' | 'fight' | 'down';

export interface GuardDef {
  id: string;
  name: string;
  role: GuardRole;
  route: V2[];
  yawRad: number;
  y?: number;
  stay?: boolean;
  zone: 'roadblock' | 'compound' | 'barracks';
}

export interface PlayerPerception {
  x: number;
  z: number;
  eyeY: number;
  stance: PlayerStance;
  speed: number;
  shine: number;
  down: boolean;
  inCoverHidden: boolean;
}

export interface CompanionTargetView {
  id: string;
  x: number;
  z: number;
  alive: boolean;
  quiet: boolean;
  tauntRange: number;
  hp: number;
  onHurt: (dmg: number, attackerId: string) => void;
}

export interface GuardTickCallbacks {
  onFireAtPlayer: (guard: GuardSim, hitChance: number) => void;
  onButtPlayer: (guard: GuardSim) => void;
  onFireAtCompanion: (guard: GuardSim, comp: CompanionTargetView, dmg: number) => void;
  onBlindShot: (guard: GuardSim, targetPos: V2) => void;
  onAlertShout: (guard: GuardSim, msg: string) => void;
}

export interface GuardEnv {
  boxes: BoxCol[];
  doors: DoorSim[];
  rooms: RoomBound[];
  bounds: WorldBounds;
  mood: 'dawn' | 'night';
  alarmDisabled: boolean;
  timeSec: number;
  allGuards: GuardSim[];
  bodies: Array<{ id: string; x: number; z: number; seen: boolean }>;
  rng?: () => number;
}

export class GuardSim {
  public readonly def: GuardDef;
  public x: number;
  public y: number;
  public z: number;
  public facingYaw: number;
  public lookOffsetYaw = 0;
  public hp: number;
  public maxHp: number;
  public state: GuardState = 'patrol';
  public suspicion = 0;
  public stagger = 0;
  public speed = 0;
  public ammo = 5;
  public pulledBySlot: 0 | 1 | 2 = 0;
  public blackoutTimer = 0;
  public windupTimer = 0;
  public buttCooldown = 0;
  public shootCooldown = 0.55;
  public animState: 'idle' | 'walk' | 'run' | 'aim' | 'shoot' | 'butt' | 'hurt' | 'die' = 'idle';
  public animSeq = 0;
  public lastKnownPos: V2;
  public pulseHighlightTimer = 0;

  private routeIdx = 0;
  private waitTimer = 0.8;
  private path: V2[] = [];
  private pathIdx = 0;
  private pathGoal: V2 | null = null;
  private repathTimer = 0;
  private stuckTimer = 0;
  private stuckAnchor: V2;
  private sweepPhase: number;
  private blindShotTimer = 0;
  private seenPlayerAlpha = 0;
  private targetCompId: string | null = null;

  constructor(def: GuardDef) {
    this.def = def;
    this.x = def.route[0].x;
    this.z = def.route[0].z;
    this.y = def.y ?? (def.role === 'tower' ? 4.6 : 0);
    this.facingYaw = def.yawRad;
    this.maxHp = def.role === 'heavy' ? 6 : def.role === 'commander' ? 4 : 2;
    this.hp = this.maxHp;
    this.lastKnownPos = { x: this.x, z: this.z };
    this.stuckAnchor = { x: this.x, z: this.z };
    this.sweepPhase = (def.id.charCodeAt(0) * 1.73) % (Math.PI * 2);
  }

  public get id(): string {
    return this.def.id;
  }

  public get alive(): boolean {
    return this.state !== 'down';
  }

  public get postPos(): V2 {
    return this.def.route[0];
  }

  public get headPos(): { x: number; y: number; z: number } {
    return { x: this.x, y: this.y + (this.def.role === 'heavy' ? 1.66 : 1.58), z: this.z };
  }

  public hurt(dmg: number, sourcePos: V2, heavyKnock = false): boolean {
    if (!this.alive) return false;
    this.hp -= dmg;
    if (this.hp <= 0.01) {
      this.hp = 0;
      this.state = 'down';
      this.animState = 'die';
      this.animSeq++;
      this.speed = 0;
      return true;
    }
    this.state = 'fight';
    this.lastKnownPos = { x: sourcePos.x, z: sourcePos.z };
    this.facingYaw = yawToRad(this, sourcePos);
    this.stagger = Math.max(this.stagger, heavyKnock ? 0.9 : 0.45);
    this.animState = 'hurt';
    this.animSeq++;
    return false;
  }

  public hear(pos: V2, radius: number, env: GuardEnv): boolean {
    if (!this.alive || this.state === 'fight') return false;
    const d = dist2(this, pos);
    const hasWallLos = hasLOS(this, this.y + 1.55, pos, 1.0, env.boxes, env.rooms);
    const effectiveR = hasWallLos ? radius : radius * 0.55;
    if (d > effectiveR) return false;

    // Panic blind fire in blackout darkness when hearing nearby movement
    if (this.blackoutTimer > 0 && d < 12 && this.blindShotTimer <= 0) {
      this.blindShotTimer = 3.0;
      this.facingYaw = yawToRad(this, pos);
      this.lastKnownPos = { x: pos.x, z: pos.z };
      return true;
    }

    this.lastKnownPos = { x: pos.x, z: pos.z };
    if (this.state === 'patrol') {
      this.state = 'sus';
      this.waitTimer = 0.7;
      this.facingYaw = yawToRad(this, pos);
    }
    if (this.def.role !== 'tower' && !this.def.stay) {
      this.goTo(this.lastKnownPos, env, true);
    }
    return true;
  }

  public pullTo(pos: V2, slot: 1 | 2, env: GuardEnv): void {
    if (!this.alive || this.def.role === 'tower' || this.def.stay) return;
    this.pulledBySlot = slot;
    this.lastKnownPos = { x: pos.x, z: pos.z };
    if (this.state !== 'fight') {
      this.state = 'search';
      this.waitTimer = 0;
      this.suspicion = Math.max(this.suspicion, 0.5);
    }
    this.goTo(pos, env, true);
  }

  public goTo(dest: V2, env: GuardEnv, force = false): void {
    if (this.def.role === 'tower') return;
    if (!force && this.path.length > 0 && this.repathTimer > 0) return;
    this.pathGoal = { x: dest.x, z: dest.z };
    this.path = findPath(this, dest, env.boxes, env.doors, env.bounds, 'guard');
    this.pathIdx = 0;
    this.repathTimer = 1.25;
    this.stuckTimer = 0;
    this.stuckAnchor = { x: this.x, z: this.z };
  }

  public computePlayerSightRate(player: PlayerPerception, env: GuardEnv): number {
    if (!this.alive || player.down || player.inCoverHidden) return 0;
    const d = dist2(this, player);
    let range = this.def.role === 'tower' ? 30 : 20;
    if (env.mood === 'night') range *= 0.76;
    if (this.blackoutTimer > 0) range *= 0.45;
    if (this.state === 'fight') range = Math.max(range, 24);

    // Modulate by stance + real light level (shine)
    if (player.stance === 'prone') range *= lerp(0.24, 0.54, player.shine);
    else if (player.stance === 'crouch') range *= lerp(0.42, 0.94, player.shine);
    else range *= lerp(0.76, 1.15, player.shine);

    if (player.speed > 3.6) range *= 1.25;
    else if (player.speed < 0.2) range *= 0.85;

    if (d > range) return 0;

    const toP = yawToRad(this, player);
    const fovHalf = this.state === 'fight' ? (100 * Math.PI) / 180 : (58 * Math.PI) / 180;
    const ang = Math.abs(angleDiffRad(this.facingYaw + this.lookOffsetYaw, toP));
    const closeBump = d < 1.8 && player.speed > 1.2;
    if (ang > fovHalf && !closeBump) return 0;

    if (!hasLOS(this, this.y + 1.62, player, player.eyeY, env.boxes, env.rooms)) return 0;
    return (1 - d / range) * 1.65 + 0.35;
  }

  private turnToward(targetYaw: number, rate: number, dt: number): void {
    const diff = angleDiffRad(this.facingYaw, targetYaw);
    this.facingYaw += diff * (1 - Math.exp(-rate * dt));
  }

  private stepPath(moveSpeed: number, dt: number, env: GuardEnv): boolean {
    if (this.path.length === 0 || this.pathIdx >= this.path.length) {
      this.speed = 0;
      return true;
    }
    const wp = this.path[this.pathIdx];
    const d = dist2(this, wp);
    if (d < 0.52) {
      this.pathIdx++;
      if (this.pathIdx >= this.path.length) {
        this.speed = 0;
        return true;
      }
    }
    const tgt = this.path[this.pathIdx];
    const yaw = yawToRad(this, tgt);
    this.turnToward(yaw, 8.5, dt);
    this.speed = moveSpeed;

    const p: V2 = { x: this.x, z: this.z };
    const res = stepWithWallSlide(p, tgt, moveSpeed, dt, 0.32, env.boxes, env.bounds, this.y);
    this.x = p.x;
    this.z = p.z;

    // Automatic stuck detection & corner-escape repathing
    this.stuckTimer += dt;
    if (this.stuckTimer >= 0.45) {
      const net = dist2(this, this.stuckAnchor);
      this.stuckAnchor = { x: this.x, z: this.z };
      this.stuckTimer = 0;
      if (net < 0.16 || res.blocked) {
        if (this.pathIdx + 1 < this.path.length && dist2(this, this.path[this.pathIdx]) < 1.35) {
          this.pathIdx++;
        } else if (this.pathGoal) {
          this.path = findPath(this, this.pathGoal, env.boxes, env.doors, env.bounds, 'guard');
          this.pathIdx = 0;
          this.repathTimer = 0.8;
        }
      }
    }
    return false;
  }

  public update(
    dt: number,
    player: PlayerPerception,
    companions: CompanionTargetView[],
    env: GuardEnv,
    cb: GuardTickCallbacks
  ): void {
    const rng = env.rng ?? Math.random;
    if (this.pulseHighlightTimer > 0) this.pulseHighlightTimer = Math.max(0, this.pulseHighlightTimer - dt);
    if (!this.alive) return;

    if (this.repathTimer > 0) this.repathTimer -= dt;
    if (this.buttCooldown > 0) this.buttCooldown -= dt;
    if (this.blindShotTimer > 0) this.blindShotTimer -= dt;
    if (this.blackoutTimer > 0) this.blackoutTimer = Math.max(0, this.blackoutTimer - dt);

    if (this.stagger > 0) {
      this.stagger = Math.max(0, this.stagger - dt);
      this.speed = 0;
      this.windupTimer = 0;
      return;
    }

    // 1. Evaluate player vision
    const rate = this.computePlayerSightRate(player, env);
    if (rate > 0) {
      this.suspicion = Math.min(1.2, this.suspicion + rate * dt * (this.state === 'patrol' ? 1.0 : 1.7));
      this.seenPlayerAlpha = Math.min(1, this.seenPlayerAlpha + dt * 3.5);
      if (this.suspicion > 0.35) {
        this.lastKnownPos = { x: player.x, z: player.z };
      }
    } else {
      this.suspicion = Math.max(0, this.suspicion - dt * 0.22);
      this.seenPlayerAlpha = Math.max(0, this.seenPlayerAlpha - dt * 1.4);
    }

    // 2. Body discovery escalates alert & reverses patrol route
    if (this.state !== 'fight') {
      for (const b of env.bodies) {
        if (b.seen) continue;
        const d = dist2(this, b);
        if (d > 10) continue;
        const ang = Math.abs(angleDiffRad(this.facingYaw, yawToRad(this, b)));
        if (ang < (65 * Math.PI) / 180 && hasLOS(this, this.y + 1.55, b, 0.45, env.boxes, env.rooms)) {
          b.seen = true;
          this.lastKnownPos = { x: b.x, z: b.z };
          this.state = 'search';
          this.waitTimer = 0;
          if (this.def.route.length > 1) this.def.route.reverse();
          this.goTo(this.lastKnownPos, env, true);
          cb.onAlertShout(this, 'Man down! Sweep the sector!');
        }
      }
    }

    // 3. Evaluate loud/visible companion threats
    let bestComp: CompanionTargetView | null = null;
    let bestCompDist = 1e9;
    for (const c of companions) {
      if (!c.alive) continue;
      const d = dist2(this, c);
      const maxD = (this.def.role === 'tower' ? 32 : 22) * (c.quiet ? 0.38 : 1.0);
      if (d > maxD) continue;
      const ang = Math.abs(angleDiffRad(this.facingYaw, yawToRad(this, c)));
      if (d > (c.quiet ? 2.5 : 5.5) && ang > (95 * Math.PI) / 180) continue;
      if (!hasLOS(this, this.y + 1.58, c, c.quiet ? 0.45 : 1.35, env.boxes, env.rooms)) continue;
      const score = d - (c.tauntRange > d ? 8 : 0);
      if (score < bestCompDist) {
        bestCompDist = score;
        bestComp = c;
      }
    }
    this.targetCompId = bestComp?.id ?? null;

    // 4. Suspicion & combat transitions
    if (this.suspicion >= 0.42 && this.state === 'patrol') {
      this.state = 'sus';
      this.waitTimer = 0.65;
      this.turnToward(yawToRad(this, player), 10, dt);
      cb.onAlertShout(this, 'Hold on... what was that?');
    }
    if ((this.suspicion >= 1.0 || (bestComp && !bestComp.quiet)) && this.state !== 'fight') {
      this.state = 'fight';
      this.shootCooldown = this.def.role === 'commander' ? 0.45 : 0.6;
      cb.onAlertShout(this, bestComp ? 'Hostile at the wire!' : 'Contact! Light him up!');
    }

    // 5. State machine execution
    if (this.state === 'fight') {
      const seeP = this.seenPlayerAlpha > 0.15 && !player.down && !player.inCoverHidden;
      const fightComp = bestComp;
      const aimAtPlayer = seeP && (!fightComp || dist2(this, player) <= dist2(this, fightComp) + 2.5);

      if (this.windupTimer > 0) {
        this.windupTimer -= dt;
        this.speed = 0;
        this.turnToward(yawToRad(this, player), 14, dt);
        if (this.windupTimer <= 0 && dist2(this, player) < 2.65 && !player.down) {
          cb.onButtPlayer(this);
          this.buttCooldown = 1.4;
        }
        return;
      }

      if (aimAtPlayer) {
        this.path = [];
        this.speed = 0;
        const d = dist2(this, player);
        const targetYaw = yawToRad(this, player);
        this.turnToward(targetYaw, 12, dt);

        // Close-quarters rifle-butt counter stops brainless bite rushing
        if (d < 2.45 && this.def.role !== 'tower' && this.buttCooldown <= 0) {
          this.windupTimer = 0.42;
          this.animState = 'butt';
          this.animSeq++;
          return;
        }

        this.shootCooldown -= dt;
        this.animState = this.shootCooldown < 0.25 ? 'aim' : 'aim';
        if (this.shootCooldown <= 0 && Math.abs(angleDiffRad(this.facingYaw, targetYaw)) < 0.28) {
          if (--this.ammo <= 0) {
            this.ammo = 5;
            this.shootCooldown = 2.1;
          } else {
            this.shootCooldown =
              this.def.role === 'commander' || this.def.role === 'heavy' ? 0.85 : 1.05;
          }
          this.animState = 'shoot';
          this.animSeq++;
          const hitChance =
            player.stance === 'stand'
              ? clamp(0.78 - d * 0.008, 0.42, 0.82)
              : player.stance === 'crouch'
                ? clamp(0.45 - d * 0.007, 0.18, 0.5)
                : 0.24;
          cb.onFireAtPlayer(this, hitChance);
        }
        return;
      }

      if (fightComp) {
        this.path = [];
        this.speed = 0;
        const targetYaw = yawToRad(this, fightComp);
        this.turnToward(targetYaw, 12, dt);
        this.shootCooldown -= dt;
        this.animState = 'aim';
        if (this.shootCooldown <= 0) {
          this.shootCooldown = 1.0;
          this.animState = 'shoot';
          this.animSeq++;
          cb.onFireAtCompanion(this, fightComp, this.def.role === 'heavy' ? 2.2 : 1.3);
        }
        return;
      }

      // Lost sight: advance to last known position
      this.state = 'search';
      this.waitTimer = 0;
      this.goTo(this.lastKnownPos, env, true);
    }

    if (this.blackoutTimer > 0) {
      // Disoriented in blackout: spin flashlight & occasionally fire blind at noise
      this.speed = 0;
      this.lookOffsetYaw = Math.sin(env.timeSec * 3.1 + this.sweepPhase) * 0.9;
      this.animState = 'aim';
      if (this.blindShotTimer <= 0 && rng() < dt * 0.28) {
        this.blindShotTimer = 4.2;
        const blindTarget = {
          x: this.x + Math.sin(this.facingYaw + this.lookOffsetYaw) * 8,
          z: this.z + Math.cos(this.facingYaw + this.lookOffsetYaw) * 8,
        };
        this.animState = 'shoot';
        this.animSeq++;
        cb.onBlindShot(this, blindTarget);
      }
      return;
    }

    if (this.state === 'sus' || this.state === 'search') {
      if (this.waitTimer > 0) {
        this.waitTimer -= dt;
        this.speed = 0;
        this.lookOffsetYaw = Math.sin(env.timeSec * 1.9 + this.sweepPhase) * 0.65;
        this.animState = 'aim';
        if (this.waitTimer <= 0 && this.def.role !== 'tower') {
          if (dist2(this, this.lastKnownPos) > 1.8) {
            this.goTo(this.lastKnownPos, env, true);
          } else {
            this.state = 'patrol';
            this.pulledBySlot = 0;
            this.lookOffsetYaw = 0;
            this.goTo(this.def.route[this.routeIdx], env, true);
          }
        }
        return;
      }
      this.lookOffsetYaw = 0;
      const arrived = this.def.role === 'tower' || this.stepPath(this.state === 'search' ? 2.55 : 1.4, dt, env);
      this.animState = this.speed > 1.8 ? 'run' : this.speed > 0.15 ? 'walk' : 'aim';
      if (arrived) {
        this.waitTimer = 2.6;
        this.path = [];
      }
      return;
    }

    // Calm patrol / watchtower sweep
    if (this.def.role === 'tower') {
      this.speed = 0;
      this.facingYaw = this.def.yawRad + Math.sin(env.timeSec * 0.24 + this.sweepPhase) * 1.25;
      this.lookOffsetYaw = 0;
      this.animState = 'idle';
      return;
    }

    const wp = this.def.route[this.routeIdx];
    if (this.def.route.length <= 1) {
      if (dist2(this, wp) > 0.6) {
        if (this.path.length === 0) this.goTo(wp, env, true);
        this.stepPath(1.15, dt, env);
        this.animState = this.speed > 0.15 ? 'walk' : 'idle';
      } else {
        this.speed = 0;
        this.lookOffsetYaw = Math.sin(env.timeSec * 0.45 + this.sweepPhase) * 0.55;
        this.turnToward(this.def.yawRad, 3.0, dt);
        this.animState = 'idle';
      }
      return;
    }

    if (this.waitTimer > 0) {
      this.waitTimer -= dt;
      this.speed = 0;
      this.lookOffsetYaw = Math.sin(env.timeSec * 1.0 + this.sweepPhase) * 0.4;
      this.animState = 'idle';
      if (this.waitTimer <= 0) {
        this.routeIdx = (this.routeIdx + 1) % this.def.route.length;
        this.lookOffsetYaw = 0;
        this.goTo(this.def.route[this.routeIdx], env, true);
      }
    } else {
      const done = this.stepPath(1.15, dt, env);
      this.animState = this.speed > 0.15 ? 'walk' : 'idle';
      if (done) this.waitTimer = 2.2;
    }
  }

  public getTargetCompId(): string | null {
    return this.targetCompId;
  }
}

/**
 * Physically pulls nearby non-tower/non-stay guards off their posts toward a loud breach or car alarm,
 * opening genuine tactical gaps in the compound defense.
 */
export function triggerRally(
  guards: GuardSim[],
  sourcePos: V2,
  noiseRadius: number,
  slot: 1 | 2,
  env: GuardEnv
): GuardSim[] {
  const effectiveRadius = noiseRadius * (env.alarmDisabled ? 0.5 : 1.0);
  const pulled: GuardSim[] = [];
  for (const g of guards) {
    if (!g.alive || g.def.role === 'tower' || g.def.stay) continue;
    if (dist2(g, sourcePos) <= effectiveRadius) {
      g.pullTo(sourcePos, slot, env);
      pulled.push(g);
    }
  }
  return pulled;
}

export function triggerBlackout(
  guards: GuardSim[],
  center: V2,
  radius: number,
  durationSec = 16
): number {
  let count = 0;
  for (const g of guards) {
    if (!g.alive) continue;
    if (dist2(g, center) <= radius) {
      g.blackoutTimer = durationSec;
      if (g.state === 'fight') {
        g.state = 'search';
        g.suspicion = 0.55;
      }
      count++;
    }
  }
  return count;
}

export function propagateNoise(guards: GuardSim[], sourcePos: V2, radius: number, env: GuardEnv): number {
  let heard = 0;
  for (const g of guards) {
    if (g.hear(sourcePos, radius, env)) heard++;
  }
  return heard;
}
