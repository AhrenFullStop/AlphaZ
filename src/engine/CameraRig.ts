import * as THREE from 'three';
import type { MissionPhase } from '../types';

export type CameraPosture = 'stand' | 'crouch' | 'sprint' | 'dive' | 'climb';

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * AAA Third-Person Spring-Arm Follow Camera (The Last of Us / MGSV / RE4 feel):
 * - Spherical orbit (yaw + pitch) around a right-shoulder pivot so the player never blocks sightlines.
 * - Gentle auto-follow behind travel direction when moving without manual drag (zero camera fighting on mobile!).
 * - Spring-arm raycast wall collision so walls/buildings never clip between camera and Cole.
 * - Seamless blends for crouch, sprint, crouch-dive, rooftop high-ground, FPS Scope Aim,
 *   Top-Down Blueprint, Go-Code half-crane whip, and zoomed-out Capture Crane Sweep.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private mapWidth: number;
  private mapDepth: number;

  // Spherical orbit angles (orbitYaw = direction camera looks in XZ: fx=sin(yaw), fz=-cos(yaw))
  private orbitYaw = 0;
  private orbitPitch = 0.29; // ~16.5 deg downward look angle (clean modern AAA 3rd-person)
  private manualOrbitCooldown = 0;

  private readonly baseFov = 56;
  private currentFov = 56;

  private crouchBlend = 0;
  private sprintBlend = 0;
  private diveBlend = 0;
  private elevationBlend = 0;
  private aimBlend = 0;
  private aiming = false;
  private punchIntensity = 0;

  // Spring-arm collision distance (pulls in fast, extends smoothly)
  private currentArmDist = 6.2;
  private collisionObjects: THREE.Object3D[] = [];

  // Blueprint top-down pan/zoom state
  private blueprintCenter = new THREE.Vector3(0, 0, 0);
  private blueprintHeight = 48;
  private minBlueprintHeight = 16;
  private maxBlueprintHeight = 86;

  // Smoothed camera position & lookAt
  private readonly currentPivot = new THREE.Vector3(0, 1.48, 22);
  private readonly currentPos = new THREE.Vector3(0, 4.5, 28);
  private readonly currentLook = new THREE.Vector3(0, 1.4, 16);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private initialized = false;

  // 1.2s Half-Crane Go-Code cinematic
  private goCinematicActive = false;
  private goCinematicTimer = 0;
  private goCinematicDuration = 1.2;
  private readonly goCinematicTarget = new THREE.Vector3();
  private onGoCinematicEnd: (() => void) | null = null;

  // Zoomed-out Capture Crane Sweep
  private captureSweepTimer = 0;
  private captureSweepDuration = 3.2;
  private readonly captureSweepCenter = new THREE.Vector3();

  // Trauma shake
  private shakeIntensity = 0;
  private shakeTime = 0;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly shakeOffset = new THREE.Vector3();
  private readonly projScratch = new THREE.Vector3();
  private readonly armDirScratch = new THREE.Vector3();
  private readonly pivotScratch = new THREE.Vector3();

  constructor(aspect = 16 / 9, mapWidth = 64, mapDepth = 52) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, Math.max(0.2, aspect), 0.25, 360);
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.updateBlueprintBounds();
  }

  private updateBlueprintBounds(): void {
    const maxDim = Math.max(this.mapWidth, this.mapDepth);
    this.minBlueprintHeight = Math.max(15, maxDim * 0.3);
    this.maxBlueprintHeight = Math.max(58, maxDim * 1.48);
    this.blueprintHeight = THREE.MathUtils.clamp(maxDim * 0.94, this.minBlueprintHeight, this.maxBlueprintHeight);
  }

  public setMapBounds(mapWidth: number, mapDepth: number): void {
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.updateBlueprintBounds();
  }

  /** Register wall/building groups so the spring-arm pulls inward instead of clipping behind walls. */
  public setCollisionObjects(objects: THREE.Object3D[]): void {
    this.collisionObjects = objects;
  }

  /** Gently aligns camera behind travel heading when jogging/sprinting forward (never fights stealth strafing). */
  public applyAutoFollow(
    dt: number,
    moveX: number,
    moveY: number,
    isMoving: boolean,
    isCrouching = false
  ): void {
    if (this.aiming || this.manualOrbitCooldown > 0 || !isMoving || isCrouching) return;
    if (Math.abs(moveX) > 0.3 && moveY > 0.25) {
      const followStrength = moveX * 0.48 * dt;
      this.orbitYaw = wrapAngle(this.orbitYaw + followStrength);
    }
  }

  public snapToPlayer(playerPos: THREE.Vector3, yaw = 0, isCrouching = true): void {
    this.orbitYaw = yaw;
    this.orbitPitch = 0.29;
    this.crouchBlend = isCrouching ? 1 : 0;
    this.sprintBlend = 0;
    this.diveBlend = 0;
    this.elevationBlend = playerPos.y > 1.2 ? 1 : 0;
    this.aimBlend = 0;
    this.aiming = false;
    this.punchIntensity = 0;
    this.currentArmDist = isCrouching ? 5.4 : 6.5;

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);
    const rx = Math.cos(this.orbitYaw);
    const rz = Math.sin(this.orbitYaw);

    const pivotY = isCrouching ? 1.22 : 1.58;
    const horizDist = this.currentArmDist * Math.cos(this.orbitPitch);
    const vertDist = this.currentArmDist * Math.sin(this.orbitPitch);

    this.currentPivot.set(playerPos.x + rx * 0.54, playerPos.y + pivotY, playerPos.z + rz * 0.54);
    this.currentPos.set(
      this.currentPivot.x - fx * horizDist,
      this.currentPivot.y + vertDist,
      this.currentPivot.z - fz * horizDist
    );
    this.currentLook.set(
      this.currentPivot.x + fx * 6.0,
      this.currentPivot.y - 0.18,
      this.currentPivot.z + fz * 6.0
    );

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.initialized = true;
  }

  public applyOrbitDelta(deltaX: number, deltaY: number): void {
    const yawSens = this.aiming ? 0.0032 : 0.0052;
    const pitchSens = this.aiming ? 0.0024 : 0.0038;
    this.orbitYaw = wrapAngle(this.orbitYaw + deltaX * yawSens);
    const minP = this.aiming ? -0.22 : 0.08;
    const maxP = this.aiming ? 0.36 : 0.68;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * pitchSens, minP, maxP);
    this.manualOrbitCooldown = 1.85;
  }

  public setBlueprintCenter(x: number, z: number): void {
    this.blueprintCenter.set(x, 0, z);
    this.clampBlueprintCenter();
  }

  public panBlueprint(dx: number, dz: number): void {
    const panScale = this.blueprintHeight * 0.0021;
    this.blueprintCenter.x -= dx * panScale;
    this.blueprintCenter.z -= dz * panScale;
    this.clampBlueprintCenter();
  }

  public zoomBlueprint(deltaScale: number): void {
    const factor = 1 - deltaScale;
    this.blueprintHeight = THREE.MathUtils.clamp(
      this.blueprintHeight * factor,
      this.minBlueprintHeight,
      this.maxBlueprintHeight
    );
  }

  private clampBlueprintCenter(): void {
    const halfW = this.mapWidth * 0.45;
    const halfD = this.mapDepth * 0.45;
    this.blueprintCenter.x = THREE.MathUtils.clamp(this.blueprintCenter.x, -halfW, halfW);
    this.blueprintCenter.z = THREE.MathUtils.clamp(this.blueprintCenter.z, -halfD, halfD);
  }

  public triggerGoCinematic(targetPos: THREE.Vector3, duration = 1.2, onEnd?: () => void): void {
    this.goCinematicActive = true;
    this.goCinematicTimer = 0;
    this.goCinematicDuration = Math.max(0.4, duration);
    this.goCinematicTarget.copy(targetPos);
    this.onGoCinematicEnd = onEnd ?? null;
  }

  public skipGoCinematic(): void {
    if (!this.goCinematicActive) return;
    this.goCinematicActive = false;
    const cb = this.onGoCinematicEnd;
    this.onGoCinematicEnd = null;
    cb?.();
  }

  public isGoCinematicActive(): boolean {
    return this.goCinematicActive;
  }

  public addShake(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.shakeIntensity = Math.min(1.0, this.shakeIntensity + amount);
  }

  public setAimMode(aiming: boolean): void {
    this.aiming = aiming;
    if (aiming) {
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch, -0.15, 0.25);
    } else {
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch, 0.16, 0.62);
    }
  }

  public startCaptureSweep(centerX: number, centerZ: number, duration = 3.2): void {
    this.captureSweepCenter.set(centerX, 0, centerZ);
    this.captureSweepDuration = duration;
    this.captureSweepTimer = duration;
  }

  public isCaptureSweeping(): boolean {
    return this.captureSweepTimer > 0;
  }

  public getCaptureSweepElapsed(): number {
    return Math.max(0, this.captureSweepDuration - this.captureSweepTimer);
  }

  public skipCaptureSweep(): void {
    this.captureSweepTimer = 0;
  }

  public addPunch(amount = 0.75): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.punchIntensity = Math.min(1.0, this.punchIntensity + amount);
  }

  public worldToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    this.projScratch.copy(worldPos).project(this.camera);
    const inFront = this.projScratch.z >= -1 && this.projScratch.z <= 1;
    const x = (this.projScratch.x + 1) * 0.5;
    const y = (1 - this.projScratch.y) * 0.5;
    const visible = inFront && x >= -0.05 && x <= 1.05 && y >= -0.05 && y <= 1.05;
    return { x, y, visible };
  }

  public screenToGround(ndcX: number, ndcY: number): THREE.Vector3 | null {
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(GROUND_PLANE, hit) ? hit : null;
  }

  public getForwardYaw(): number {
    return this.orbitYaw;
  }

  public resize(width: number, height: number): void {
    const safeH = Math.max(1, height);
    this.camera.aspect = Math.max(0.2, width / safeH);
    this.camera.updateProjectionMatrix();
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    mode: MissionPhase,
    postureOrCrouch: CameraPosture | boolean = false
  ): void {
    const step = Math.min(Math.max(dt, 0.0001), 0.1);
    if (this.manualOrbitCooldown > 0) {
      this.manualOrbitCooldown = Math.max(0, this.manualOrbitCooldown - step);
    }

    const posture: CameraPosture =
      typeof postureOrCrouch === 'boolean' ? (postureOrCrouch ? 'crouch' : 'stand') : postureOrCrouch;

    if (!this.initialized) {
      this.snapToPlayer(playerPos, this.orbitYaw, posture === 'crouch');
    }

    const blendRate = 1 - Math.exp(-10 * step);
    this.crouchBlend += ((posture === 'crouch' ? 1 : 0) - this.crouchBlend) * blendRate;
    this.sprintBlend += ((posture === 'sprint' ? 1 : 0) - this.sprintBlend) * blendRate;
    this.diveBlend += ((posture === 'dive' ? 1 : 0) - this.diveBlend) * (1 - Math.exp(-15 * step));
    this.elevationBlend += ((playerPos.y > 1.2 ? 1 : 0) - this.elevationBlend) * (1 - Math.exp(-5.5 * step));
    this.aimBlend += ((this.aiming ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-14 * step));

    if (this.punchIntensity > 0) {
      this.punchIntensity = Math.max(0, this.punchIntensity - step * 3.8);
    }

    let dampSpeed = 12.0;
    let desiredFov = this.baseFov;

    if (this.goCinematicActive) {
      this.goCinematicTimer += step;
      const t = Math.min(1, this.goCinematicTimer / this.goCinematicDuration);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const cranePeak = Math.sin(ease * Math.PI);

      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);

      const midX = THREE.MathUtils.lerp(playerPos.x, this.goCinematicTarget.x, cranePeak * 0.72);
      const midZ = THREE.MathUtils.lerp(playerPos.z, this.goCinematicTarget.z, cranePeak * 0.72);
      const craneHeight = THREE.MathUtils.lerp(5.2, 16.5, cranePeak);
      const craneBack = THREE.MathUtils.lerp(7.0, 14.0, cranePeak);

      this.desiredPos.set(midX - fx * craneBack, craneHeight, midZ - fz * craneBack);
      this.desiredLook.set(
        THREE.MathUtils.lerp(playerPos.x, this.goCinematicTarget.x, cranePeak * 0.88),
        1.0,
        THREE.MathUtils.lerp(playerPos.z, this.goCinematicTarget.z, cranePeak * 0.88)
      );
      desiredFov = this.baseFov + cranePeak * 4.5;
      dampSpeed = 9.0;

      if (this.goCinematicTimer >= this.goCinematicDuration) {
        this.goCinematicActive = false;
        const cb = this.onGoCinematicEnd;
        this.onGoCinematicEnd = null;
        cb?.();
      }
    } else if (mode === 'blueprint') {
      this.desiredPos.set(
        this.blueprintCenter.x,
        this.blueprintHeight,
        this.blueprintCenter.z + this.blueprintHeight * 0.22
      );
      this.desiredLook.set(this.blueprintCenter.x, 0, this.blueprintCenter.z);
      desiredFov = 48;
      dampSpeed = 11.0;
    } else if (mode === 'tactical_pause') {
      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);
      this.desiredPos.set(playerPos.x - fx * 11.5, playerPos.y + 13.5, playerPos.z - fz * 11.5);
      this.desiredLook.set(playerPos.x + fx * 2.4, playerPos.y + 0.6, playerPos.z + fz * 2.4);
      desiredFov = 52;
      dampSpeed = 10.5;
    } else if (this.captureSweepTimer > 0) {
      this.captureSweepTimer = Math.max(0, this.captureSweepTimer - step);
      const progress = 1 - this.captureSweepTimer / Math.max(0.1, this.captureSweepDuration);
      const angle = this.orbitYaw + progress * 1.2;
      const sweepRadius = 21 + Math.sin(progress * Math.PI) * 6;
      const sweepHeight = 16 + Math.sin(progress * Math.PI) * 7;
      this.desiredPos.set(
        this.captureSweepCenter.x - Math.sin(angle) * sweepRadius,
        sweepHeight,
        this.captureSweepCenter.z + Math.cos(angle) * sweepRadius
      );
      this.desiredLook.set(this.captureSweepCenter.x, 1.2, this.captureSweepCenter.z);
      desiredFov = 54;
      dampSpeed = 4.2;
    } else {
      // AAA Modern Over-the-Shoulder Spring-Arm Camera
      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);
      const rx = Math.cos(this.orbitYaw);
      const rz = Math.sin(this.orbitYaw);

      let targetArm = 6.5;
      let pivotY = 1.58;
      let shoulder = 0.56;

      // Crouch: tighter stealth shoulder
      targetArm = THREE.MathUtils.lerp(targetArm, 5.4, this.crouchBlend);
      pivotY = THREE.MathUtils.lerp(pivotY, 1.22, this.crouchBlend);
      shoulder = THREE.MathUtils.lerp(shoulder, 0.6, this.crouchBlend);

      // Sprint: dynamic wider chase
      targetArm = THREE.MathUtils.lerp(targetArm, 6.9, this.sprintBlend);

      // Dive: low kinetic action
      targetArm = THREE.MathUtils.lerp(targetArm, 4.4, this.diveBlend);
      pivotY = THREE.MathUtils.lerp(pivotY, 0.72, this.diveBlend);

      // Rooftop survey: pull back smoothly to read the compound
      targetArm += this.elevationBlend * 1.8;

      // FPS Scope / Aim Over-the-Shoulder
      targetArm = THREE.MathUtils.lerp(targetArm, 1.85, this.aimBlend);
      pivotY = THREE.MathUtils.lerp(pivotY, 1.54, this.aimBlend);
      shoulder = THREE.MathUtils.lerp(shoulder, 0.64, this.aimBlend);

      // Bite punch pull-in
      targetArm = Math.max(1.5, targetArm - this.punchIntensity * 0.9);

      // Smooth pivot tracks player cleanly without jitter
      this.pivotScratch.set(
        playerPos.x + rx * shoulder,
        playerPos.y + pivotY,
        playerPos.z + rz * shoulder
      );
      this.currentPivot.lerp(this.pivotScratch, 1 - Math.exp(-16 * step));

      // Spherical arm direction from pivot to camera
      const cosP = Math.cos(this.orbitPitch);
      const sinP = Math.sin(this.orbitPitch);
      this.armDirScratch.set(-fx * cosP, sinP, -fz * cosP).normalize();

      // Spring-arm wall collision raycast (prevents camera clipping behind walls!)
      let resolvedArm = targetArm;
      if (this.collisionObjects.length > 0 && !this.aiming) {
        this.raycaster.set(this.currentPivot, this.armDirScratch);
        this.raycaster.near = 0.35;
        this.raycaster.far = targetArm + 0.35;
        const hits = this.raycaster.intersectObjects(this.collisionObjects, true);
        if (hits.length > 0 && hits[0].distance < resolvedArm) {
          resolvedArm = Math.max(1.8, hits[0].distance - 0.38);
        }
      }

      // Fast pull-in on collision, smooth pull-out when clear
      const armLerp = resolvedArm < this.currentArmDist ? 22 : 7;
      this.currentArmDist += (resolvedArm - this.currentArmDist) * (1 - Math.exp(-armLerp * step));

      this.desiredPos
        .copy(this.currentPivot)
        .addScaledVector(this.armDirScratch, this.currentArmDist);
      if (this.desiredPos.y < playerPos.y + 0.85) {
        this.desiredPos.y = playerPos.y + 0.85;
      }

      const lookDist = THREE.MathUtils.lerp(8.5, 22.0, this.aimBlend);
      const lookPitchDrop = Math.sin(this.orbitPitch) * lookDist * 0.22;
      this.desiredLook.set(
        this.currentPivot.x + fx * lookDist,
        this.currentPivot.y - lookPitchDrop,
        this.currentPivot.z + fz * lookDist
      );

      desiredFov = THREE.MathUtils.lerp(
        this.baseFov + this.sprintBlend * 4.5 + this.elevationBlend * 3.0 - this.punchIntensity * 6.0,
        36,
        this.aimBlend
      );
      dampSpeed = this.aiming ? 20.0 : 14.0;
    }

    const alpha = 1 - Math.exp(-dampSpeed * step);
    this.currentPos.lerp(this.desiredPos, alpha);
    this.currentLook.lerp(this.desiredLook, alpha);

    const nextFov = this.currentFov + (desiredFov - this.currentFov) * (1 - Math.exp(-12 * step));
    if (Math.abs(nextFov - this.currentFov) > 0.02) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Decaying trauma shake
    this.shakeOffset.set(0, 0, 0);
    if (this.shakeIntensity > 0.002) {
      this.shakeTime += step * 48;
      const mag = this.shakeIntensity * this.shakeIntensity * 0.5;
      this.shakeOffset.set(
        Math.sin(this.shakeTime * 1.17) * mag,
        Math.cos(this.shakeTime * 1.63) * mag * 0.7,
        Math.sin(this.shakeTime * 0.91 + 1.4) * mag
      );
      this.shakeIntensity = Math.max(0, this.shakeIntensity - step * 2.4);
    }

    this.camera.position.copy(this.currentPos).add(this.shakeOffset);
    this.camera.lookAt(
      this.currentLook.x + this.shakeOffset.x * 0.35,
      this.currentLook.y + this.shakeOffset.y * 0.35,
      this.currentLook.z + this.shakeOffset.z * 0.35
    );
  }
}
