import { angleDiffRad, dist2, raycastWorld, yawToRad, type BoxCol, type V2 } from './NavWorld';

export type PlayerStance = 'stand' | 'crouch' | 'prone';

export interface PlayerVitals {
  hits: number;
  maxHits: number;
  recoverTimer: number;
  healTickTimer: number;
  staggerTimer: number;
  down: boolean;
}

export function createPlayerVitals(maxHits = 3): PlayerVitals {
  return {
    hits: 0,
    maxHits,
    recoverTimer: 0,
    healTickTimer: 0,
    staggerTimer: 0,
    down: false,
  };
}

export function applyPlayerHit(
  vitals: PlayerVitals,
  dmgHits = 1,
  staggerSec = 0
): boolean {
  if (vitals.down) return false;
  vitals.hits = Math.min(vitals.maxHits, vitals.hits + dmgHits);
  vitals.recoverTimer = 5.5;
  vitals.healTickTimer = 4.5;
  if (staggerSec > 0) {
    vitals.staggerTimer = Math.max(vitals.staggerTimer, staggerSec);
  }
  if (vitals.hits >= vitals.maxHits) {
    vitals.down = true;
    return true;
  }
  return false;
}

export function tickPlayerVitals(vitals: PlayerVitals, dt: number): void {
  if (vitals.down) return;
  if (vitals.staggerTimer > 0) vitals.staggerTimer = Math.max(0, vitals.staggerTimer - dt);
  if (vitals.hits <= 0) return;
  if (vitals.recoverTimer > 0) {
    vitals.recoverTimer -= dt;
  } else {
    vitals.healTickTimer -= dt;
    if (vitals.healTickTimer <= 0) {
      vitals.hits = Math.max(0, vitals.hits - 1);
      vitals.healTickTimer = 4.5;
    }
  }
}

// ---------------------------------------------------------------------------
// 1.4-Second Committed Neck-Bite (No teleport lunge, interruptible by cover fire)
// ---------------------------------------------------------------------------

export const BITE_DURATION_SEC = 1.4;
export const BITE_MAX_RANGE = 1.9;

export interface BiteCommitState {
  active: boolean;
  targetId: string | null;
  elapsed: number;
  duration: number;
  interrupted: boolean;
}

export function createBiteState(): BiteCommitState {
  return { active: false, targetId: null, elapsed: 0, duration: BITE_DURATION_SEC, interrupted: false };
}

export interface BiteCandidateGuard {
  id: string;
  x: number;
  z: number;
  facingYaw: number;
  alive: boolean;
  state: 'patrol' | 'sus' | 'search' | 'fight' | 'down';
  stagger: number;
}

export function canStartBite(
  playerPos: V2,
  guard: BiteCandidateGuard,
  hasLineOfSight: boolean
): boolean {
  if (!guard.alive || guard.state === 'down' || !hasLineOfSight) return false;
  if (dist2(playerPos, guard) > BITE_MAX_RANGE) return false;
  if (guard.state !== 'fight' || guard.stagger > 0) return true;
  // Alerted unstaggered guard can only be bitten from behind (> 95 deg flank)
  const guardToPlayer = yawToRad(guard, playerPos);
  const absOff = Math.abs(angleDiffRad(guard.facingYaw, guardToPlayer));
  return absOff >= (95 * Math.PI) / 180;
}

export function startBite(state: BiteCommitState, guardId: string): void {
  state.active = true;
  state.targetId = guardId;
  state.elapsed = 0;
  state.duration = BITE_DURATION_SEC;
  state.interrupted = false;
}

/**
 * Interrupts an in-progress bite when a DIFFERENT guard hits Cole.
 * Returns true if the bite was canceled.
 */
export function interruptBiteOnHit(state: BiteCommitState): boolean {
  if (!state.active) return false;
  state.active = false;
  state.targetId = null;
  state.elapsed = 0;
  state.interrupted = true;
  return true;
}

export function tickBite(
  state: BiteCommitState,
  dt: number
): { finished: boolean; progress: number; targetId: string | null } {
  if (!state.active || !state.targetId) {
    return { finished: false, progress: 0, targetId: null };
  }
  state.elapsed += dt;
  const progress = Math.min(1, state.elapsed / state.duration);
  if (state.elapsed >= state.duration) {
    const id = state.targetId;
    state.active = false;
    state.targetId = null;
    state.elapsed = 0;
    return { finished: true, progress: 1, targetId: id };
  }
  return { finished: false, progress, targetId: state.targetId };
}

// ---------------------------------------------------------------------------
// Auto Cover-Lean (Crouched near barrier + ADS leans smoothly around/over edge)
// ---------------------------------------------------------------------------

export interface CoverLeanResult {
  active: boolean;
  nearCover: boolean;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rollRad: number;
  coverExposed: boolean;
}

export function computeCoverLean(
  playerPos: V2,
  eyeY: number,
  yawRad: number,
  stance: PlayerStance,
  adsActive: boolean,
  boxes: BoxCol[]
): CoverLeanResult {
  const none: CoverLeanResult = {
    active: false,
    nearCover: false,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    rollRad: 0,
    coverExposed: false,
  };
  if (stance !== 'crouch') return none;

  const fx = Math.sin(yawRad);
  const fz = Math.cos(yawRad);
  const rx = -fz;
  const rz = fx;

  // Check if crouched right behind a barrier or doorframe edge
  const fwdProbe = raycastWorld(
    playerPos.x,
    eyeY,
    playerPos.z,
    playerPos.x + fx * 1.3,
    eyeY,
    playerPos.z + fz * 1.3,
    boxes,
    true
  );

  const nearLowCover = fwdProbe.hit && fwdProbe.box && fwdProbe.box.h >= 0.7 && fwdProbe.box.h <= 1.85;
  const nearWallEdge = fwdProbe.hit && fwdProbe.box && fwdProbe.box.h > 1.85;
  if (!nearLowCover && !nearWallEdge) return none;

  if (!adsActive) {
    return { ...none, nearCover: true };
  }

  // Prefer leaning over low concrete barrier first
  if (nearLowCover && fwdProbe.box) {
    const overY = Math.max(eyeY + 0.44, fwdProbe.box.h + 0.16);
    const overClear = !raycastWorld(
      playerPos.x,
      overY,
      playerPos.z,
      playerPos.x + fx * 8,
      overY,
      playerPos.z + fz * 8,
      boxes,
      true
    ).hit;
    if (overClear) {
      return {
        active: true,
        nearCover: true,
        offsetX: 0,
        offsetY: Math.min(0.58, overY - eyeY),
        offsetZ: fx * 0.12,
        rollRad: 0,
        coverExposed: true,
      };
    }
  }

  // Side peek right then left
  for (const side of [1, -1] as const) {
    const px = playerPos.x + rx * side * 0.62;
    const pz = playerPos.z + rz * side * 0.62;
    const blockedSide = raycastWorld(playerPos.x, eyeY, playerPos.z, px, eyeY, pz, boxes, true).hit;
    if (blockedSide) continue;
    const clearFwd = !raycastWorld(px, eyeY, pz, px + fx * 7, eyeY, pz + fz * 7, boxes, true).hit;
    if (clearFwd) {
      return {
        active: true,
        nearCover: true,
        offsetX: rx * side * 0.56,
        offsetY: 0.08,
        offsetZ: rz * side * 0.56,
        rollRad: -side * 0.16,
        coverExposed: true,
      };
    }
  }

  return { ...none, nearCover: true };
}

// ---------------------------------------------------------------------------
// Scarce Ammo + Crisp Head-Lock ADS Auto-Fire
// ---------------------------------------------------------------------------

export interface HeadLockTarget {
  id: string;
  headX: number;
  headY: number;
  headZ: number;
  alive: boolean;
}

export interface HeadLockEvalResult {
  lockedTargetId: string | null;
  angleDeg: number;
  progress: number;
  autoFire: boolean;
}

export const HEAD_LOCK_CONE_DEG = 4.5;
export const HEAD_LOCK_COMMIT_SEC = 0.16;

export function evaluateAdsHeadLock(opts: {
  adsActive: boolean;
  ammo: number;
  fireCooldown: number;
  maxRange: number;
  camPos: { x: number; y: number; z: number };
  camDir: { x: number; y: number; z: number };
  targets: HeadLockTarget[];
  boxes: BoxCol[];
  prevLockId: string | null;
  prevLockTimer: number;
  dt: number;
}): { result: HeadLockEvalResult; nextLockId: string | null; nextLockTimer: number } {
  if (!opts.adsActive || opts.ammo <= 0) {
    return {
      result: { lockedTargetId: null, angleDeg: 99, progress: 0, autoFire: false },
      nextLockId: null,
      nextLockTimer: 0,
    };
  }

  const lenDir = Math.hypot(opts.camDir.x, opts.camDir.y, opts.camDir.z) || 1;
  const dx0 = opts.camDir.x / lenDir;
  const dy0 = opts.camDir.y / lenDir;
  const dz0 = opts.camDir.z / lenDir;

  let bestId: string | null = null;
  let bestAng = HEAD_LOCK_CONE_DEG;

  for (const t of opts.targets) {
    if (!t.alive) continue;
    const tx = t.headX - opts.camPos.x;
    const ty = t.headY - opts.camPos.y;
    const tz = t.headZ - opts.camPos.z;
    const d = Math.hypot(tx, ty, tz);
    if (d < 0.5 || d > opts.maxRange) continue;
    const dot = Math.min(1, Math.max(-1, (tx * dx0 + ty * dy0 + tz * dz0) / d));
    const angDeg = (Math.acos(dot) * 180) / Math.PI;
    if (angDeg > bestAng) continue;
    const block = raycastWorld(
      opts.camPos.x,
      opts.camPos.y,
      opts.camPos.z,
      t.headX,
      t.headY,
      t.headZ,
      boxesOrEmpty(opts.boxes),
      true
    );
    if (block.hit && block.t < 0.94) continue;
    bestAng = angDeg;
    bestId = t.id;
  }

  if (!bestId) {
    return {
      result: { lockedTargetId: null, angleDeg: 99, progress: 0, autoFire: false },
      nextLockId: null,
      nextLockTimer: 0,
    };
  }

  const timer = opts.prevLockId === bestId ? opts.prevLockTimer + opts.dt : opts.dt;
  const progress = Math.min(1, timer / HEAD_LOCK_COMMIT_SEC);
  const autoFire = opts.fireCooldown <= 0 && timer >= HEAD_LOCK_COMMIT_SEC;

  return {
    result: {
      lockedTargetId: bestId,
      angleDeg: bestAng,
      progress,
      autoFire,
    },
    nextLockId: autoFire ? null : bestId,
    nextLockTimer: autoFire ? 0 : timer,
  };
}

function boxesOrEmpty(boxes: BoxCol[]): BoxCol[] {
  return boxes;
}
