// Pure, unit-testable 3D first-person weapon ballistics & targeting system.
// Respects full vertical camera pitch (watchtowers & rooftops), prioritizes head aim,
// and cleanly evaluates Riot Heavy frontal shield deflection.

import { WEAPONS, type FirearmId, type WeaponSpec } from '../../data/weapons';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export type ShootTargetKind =
  | 'propane'
  | 'human'
  | 'tower'
  | 'wood'
  | 'lamp'
  | 'feral_cage'
  | 'oil_slick';

export interface ShootHumanCandidate {
  id: string;
  alive: boolean;
  pos: Vec3Like;
  archetype: string;
  facingYaw: number;
  shieldBroken?: boolean;
  injured?: boolean;
  hasClearLOS: boolean;
}

export interface ShootObstacleCandidate {
  id: string;
  kind: 'propane' | 'oil_slick' | 'feral_cage' | 'watchtower' | 'lamp_pole' | 'wall_wood_weak';
  pos: Vec3Like;
  destroyed: boolean;
  powered?: boolean;
  cageOpened?: boolean;
  fireTimer?: number;
  hasClearLOS: boolean;
}

export interface ShootTarget {
  kind: ShootTargetKind;
  pos: Vec3Like;
  isHeadAim: boolean;
  angleRad: number;
  dist: number;
  humanId?: string;
  obstacleId?: string;
}

export const HUMAN_HEAD_OFFSET_Y = 1.54;
export const HUMAN_TORSO_OFFSET_Y = 1.05;

/** Returns true if an attack from `attackerPos` hits a Riot Heavy's intact frontal 120° ballistic shield. */
export function evaluateRiotShieldBlock(
  attackerPos: Vec3Like,
  targetPos: Vec3Like,
  targetFacingYaw: number,
  shieldBroken?: boolean,
  injured?: boolean
): boolean {
  if (shieldBroken || injured) return false;
  const toAttX = attackerPos.x - targetPos.x;
  const toAttZ = attackerPos.z - targetPos.z;
  const dist = Math.hypot(toAttX, toAttZ);
  if (dist < 0.05) return false;
  const dotFront =
    (toAttX / dist) * Math.sin(targetFacingYaw) + (toAttZ / dist) * Math.cos(targetFacingYaw);
  return dotFront > 0.5;
}

export interface CrosshairTargetParams {
  weaponId: FirearmId;
  specOverride?: WeaponSpec;
  isAiming: boolean;
  eyePos: Vec3Like;
  forwardDir: Vec3Like;
  humans: readonly ShootHumanCandidate[];
  obstacles: readonly ShootObstacleCandidate[];
}

interface RayMetrics {
  dist: number;
  proj: number;
  perpDist: number;
  angleRad: number;
}

function measurePointToRay(
  eye: Vec3Like,
  dir: Vec3Like,
  target: Vec3Like
): RayMetrics {
  const tx = target.x - eye.x;
  const ty = target.y - eye.y;
  const tz = target.z - eye.z;
  const dist = Math.hypot(tx, ty, tz);
  if (dist < 0.001) return { dist: 0, proj: 0, perpDist: Infinity, angleRad: Math.PI };
  const proj = tx * dir.x + ty * dir.y + tz * dir.z;
  const rx = tx - dir.x * proj;
  const ry = ty - dir.y * proj;
  const rz = tz - dir.z * proj;
  const perpDist = Math.hypot(rx, ry, rz);
  const cosAng = Math.max(-1, Math.min(1, proj / dist));
  const angleRad = Math.acos(cosAng);
  return { dist, proj, perpDist, angleRad };
}

/**
 * True 3D camera-ray / tight-cone crosshair target resolver.
 * - Full vertical pitch: accurately aims up at watchtower snipers or down from rooftops.
 * - Strongly prioritizes HEAD locks so aiming at a head ALWAYS triggers clean headshots.
 * - Zero 48° sideways snapping!
 */
export function findBestCrosshairTarget(params: CrosshairTargetParams): ShootTarget | null {
  const spec = params.specOverride ?? WEAPONS[params.weaponId];
  const { eyePos, isAiming } = params;

  const dLen = Math.hypot(params.forwardDir.x, params.forwardDir.y, params.forwardDir.z);
  if (dLen < 0.0001) return null;
  const fwd: Vec3Like = {
    x: params.forwardDir.x / dLen,
    y: params.forwardDir.y / dLen,
    z: params.forwardDir.z / dLen,
  };

  const maxRange = spec.range;
  const maxConeRad = ((isAiming ? spec.adsConeDeg : spec.hipConeDeg) * Math.PI) / 180;
  const headTol = isAiming ? spec.headTolAds : spec.headTolHip;
  const bodyTol = isAiming ? 0.56 : 0.44;

  let bestScore = Infinity;
  let best: ShootTarget | null = null;

  const consider = (cand: ShootTarget, scoreBias: number) => {
    const score = cand.angleRad * 12.0 + cand.dist * 0.015 + scoreBias;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  };

  for (const h of params.humans) {
    if (!h.alive || !h.hasClearLOS) continue;

    // 1. Check HEAD hitbox first (generous crisp radius while ADS so auto-fire on head aim feels amazing!)
    const headPt: Vec3Like = { x: h.pos.x, y: h.pos.y + HUMAN_HEAD_OFFSET_Y, z: h.pos.z };
    const hm = measurePointToRay(eyePos, fwd, headPt);
    const headInRange = hm.proj > 0.35 && hm.dist <= maxRange;
    if (headInRange && (hm.perpDist <= headTol || hm.angleRad <= maxConeRad * 0.65)) {
      // Strong negative bias guarantees head aim beats torso/propane!
      consider(
        {
          kind: 'human',
          pos: headPt,
          isHeadAim: true,
          angleRad: hm.angleRad,
          dist: hm.dist,
          humanId: h.id,
        },
        -1.2
      );
      continue;
    }

    // 2. Otherwise check TORSO hitbox within tight camera cone
    const torsoPt: Vec3Like = { x: h.pos.x, y: h.pos.y + HUMAN_TORSO_OFFSET_Y, z: h.pos.z };
    const tm = measurePointToRay(eyePos, fwd, torsoPt);
    if (tm.proj > 0.35 && tm.dist <= maxRange && (tm.perpDist <= bodyTol || tm.angleRad <= maxConeRad)) {
      consider(
        {
          kind: 'human',
          pos: torsoPt,
          isHeadAim: false,
          angleRad: tm.angleRad,
          dist: tm.dist,
          humanId: h.id,
        },
        0.0
      );
    }
  }

  for (const obs of params.obstacles) {
    if (obs.destroyed || !obs.hasClearLOS) continue;
    let kind: ShootTargetKind | null = null;
    let hitY = 0.9;
    let tol = 0.55;
    let bias = 0.25;

    if (obs.kind === 'propane') {
      kind = 'propane';
      hitY = 0.85;
      tol = 0.6;
      bias = 0.1;
    } else if (obs.kind === 'oil_slick' && (obs.fireTimer ?? 0) <= 0) {
      kind = 'oil_slick';
      hitY = 0.12;
      tol = 1.15;
      bias = 0.45;
    } else if (obs.kind === 'feral_cage' && !obs.cageOpened) {
      kind = 'feral_cage';
      hitY = 1.1;
      tol = 0.85;
      bias = 0.3;
    } else if (obs.kind === 'watchtower' && obs.powered !== false) {
      kind = 'tower';
      hitY = 4.4;
      tol = 0.85;
      bias = 0.35;
    } else if (obs.kind === 'lamp_pole' && obs.powered !== false) {
      kind = 'lamp';
      hitY = 3.6;
      tol = 0.52;
      bias = 0.4;
    } else if (obs.kind === 'wall_wood_weak' && spec.canBreachWood) {
      kind = 'wood';
      hitY = 1.4;
      tol = 1.0;
      bias = 0.5;
    }

    if (!kind) continue;
    const pt: Vec3Like = { x: obs.pos.x, y: hitY, z: obs.pos.z };
    const m = measurePointToRay(eyePos, fwd, pt);
    if (m.proj > 0.35 && m.dist <= maxRange && (m.perpDist <= tol || m.angleRad <= maxConeRad)) {
      consider(
        {
          kind,
          pos: pt,
          isHeadAim: false,
          angleRad: m.angleRad,
          dist: m.dist,
          obstacleId: obs.id,
        },
        bias
      );
    }
  }

  return best;
}

/** Projects a miss tracer cleanly along the true 3D camera ray (honoring vertical pitch). */
export function computeMissPoint(eyePos: Vec3Like, forwardDir: Vec3Like, range: number): Vec3Like {
  const len = Math.hypot(forwardDir.x, forwardDir.y, forwardDir.z) || 1;
  return {
    x: eyePos.x + (forwardDir.x / len) * range,
    y: eyePos.y + (forwardDir.y / len) * range,
    z: eyePos.z + (forwardDir.z / len) * range,
  };
}
