import * as THREE from 'three';
import type { MissionPhase } from '../types';

export type CameraPosture = 'stand' | 'crouch' | 'prone' | 'sprint' | 'dive' | 'climb';

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

// View-feel constants inspired by ethanplusai/zombies/src/player/view.js
const STEP_LEN = 1.9;
const STEP_LEN_SPRINT = 2.3;
const BOB_Y = 0.025;
const BOB_X = 0.015;
const BOB_ROLL = 0.0035;
const DIP_K = 140;
const DIP_DAMP = 2 * Math.sqrt(DIP_K) * 0.75; // ~17.7
const DIP_MAX = 0.14;
const RECOIL_KEEP = 0.25;
const RECOIL_RECOVER = 9.0;
const HIT_ROLL = 0.055;
const HIT_PITCH = 0.028;
const HIT_RECOVER = 6.5;

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * First-Person Tactical Stealth Camera + Seamless Blueprint / Tactical Pause / Crane Modes.
 * Convention:
 * - orbitYaw = 0 looks toward -Z; +orbitYaw turns RIGHT toward +X (fx = sin(yaw), fz = -cos(yaw)).
 * - fpPitch = + looks UP, - looks DOWN (clamped to [-1.25, +1.25] rad).
 * - FP Euler ('YXZ'): rotation.set(pitch, -yaw, roll).
 * - Non-FP modes (Blueprint overhead, Tactical Pause slow-mo, Go-Code half-crane, Capture Sweep)
 *   smoothly blend using camera.lookAt and return right back to crisp First-Person eye view!
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private mapWidth: number;
  private mapDepth: number;

  private orbitYaw = 0;
  private fpPitch = 0;

  private readonly baseFov = 68;
  private currentFov = 68;

  private crouchBlend = 0;
  private proneBlend = 0;
  private sprintBlend = 0;
  private diveBlend = 0;
  private aimBlend = 0;
  private lensBlend = 0;
  private aiming = false;
  private lensActive = false;
  private eyeHeight = 1.62;
  private deadBlend = 0;

  // Distance-driven FP head bob & step trigger
  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private hasLastPlayer = false;
  private bobPhase = 0;
  private lastStepIndex = 0;
  private bobStrength = 0;
  private steppedThisFrame = false;

  // Landing dip spring
  private dip = 0;
  private dipVel = 0;

  // Weapon recoil & directional damage tilt
  private recoilP = 0;
  private recoilY = 0;
  private hitRoll = 0;
  private hitPitch = 0;

  // Kept for API compatibility (no spring-arm in FP)
  private collisionObjects: THREE.Object3D[] = [];

  // Blueprint top-down pan/zoom state
  private blueprintCenter = new THREE.Vector3(0, 0, 0);
  private blueprintHeight = 68;
  private minBlueprintHeight = 20;
  private maxBlueprintHeight = 128;

  // Smoothed non-FP transition state
  private readonly currentPos = new THREE.Vector3(0, 1.62, 28);
  private readonly currentLook = new THREE.Vector3(0, 1.62, 16);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private initialized = false;
  private wasNonFp = false;

  // Live Hold-to-Watch Hero Crane (holds overhead tracking Hero while button held!)
  private heroCraneActive = false;
  private heroCraneHeld = false;
  private heroCraneElapsed = 0;
  private heroCraneMinDuration = 0.65;
  private heroCraneGetter: (() => THREE.Vector3 | null) | null = null;
  private readonly heroCraneLastPos = new THREE.Vector3();
  private onHeroCraneEnd: (() => void) | null = null;

  // Legacy short Go-Code cinematic
  private goCinematicActive = false;
  private goCinematicTimer = 0;
  private goCinematicDuration = 1.2;
  private readonly goCinematicTarget = new THREE.Vector3();
  private onGoCinematicEnd: (() => void) | null = null;

  // Smooth Jitter-Free Zoomed-out Capture Crane Sweep
  private captureSweepTimer = 0;
  private captureSweepDuration = 2.6;
  private readonly captureSweepCenter = new THREE.Vector3();
  private readonly captureStartPos = new THREE.Vector3();
  private readonly captureStartLook = new THREE.Vector3();
  private captureStartYaw = 0;

  // Trauma shake
  private shakeIntensity = 0;
  private shakeTime = 0;

  // Reusable scratch objects
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly projScratch = new THREE.Vector3();

  constructor(aspect = 16 / 9, mapWidth = 92, mapDepth = 74) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, Math.max(0.2, aspect), 0.12, 420);
    this.camera.rotation.order = 'YXZ';
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.updateBlueprintBounds();
  }

  private updateBlueprintBounds(): void {
    const maxDim = Math.max(this.mapWidth, this.mapDepth);
    this.minBlueprintHeight = Math.max(18, maxDim * 0.28);
    this.maxBlueprintHeight = Math.max(76, maxDim * 1.48);
    this.blueprintHeight = THREE.MathUtils.clamp(maxDim * 0.96, this.minBlueprintHeight, this.maxBlueprintHeight);
  }

  public setMapBounds(mapWidth: number, mapDepth: number): void {
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.updateBlueprintBounds();
  }

  public setCollisionObjects(objects: THREE.Object3D[]): void {
    this.collisionObjects = objects;
    void this.collisionObjects;
  }

  /** No auto-follow fighting in true First-Person (player always owns exact look heading). */
  public applyAutoFollow(
    _dt: number,
    _moveX: number,
    _moveY: number,
    _isMoving: boolean,
    _isCrouching = false
  ): void {
    // Intentional no-op in First-Person
  }

  public isFirstPersonActive(mode: MissionPhase): boolean {
    return (
      (mode === 'scout' || mode === 'raid' || mode === 'captured' || mode === 'defeat') &&
      !this.goCinematicActive &&
      !this.heroCraneActive &&
      this.captureSweepTimer <= 0
    );
  }

  public didStepThisFrame(): boolean {
    return this.steppedThisFrame;
  }

  public snapToPlayer(playerPos: THREE.Vector3, yaw = 0, isCrouching = false): void {
    this.orbitYaw = wrapAngle(yaw);
    this.fpPitch = 0;
    this.crouchBlend = isCrouching ? 1 : 0;
    this.sprintBlend = 0;
    this.diveBlend = 0;
    this.aimBlend = 0;
    this.aiming = false;
    this.deadBlend = 0;
    this.eyeHeight = isCrouching ? 0.92 : 1.62;
    this.lastPlayerX = playerPos.x;
    this.lastPlayerZ = playerPos.z;
    this.hasLastPlayer = true;
    this.dip = 0;
    this.dipVel = 0;
    this.recoilP = 0;
    this.recoilY = 0;
    this.hitRoll = 0;
    this.hitPitch = 0;
    this.wasNonFp = false;

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);
    this.currentPos.set(playerPos.x, playerPos.y + this.eyeHeight, playerPos.z);
    this.currentLook.set(playerPos.x + fx * 10, playerPos.y + this.eyeHeight, playerPos.z + fz * 10);

    this.camera.position.copy(this.currentPos);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.fpPitch, -this.orbitYaw, 0);
    this.initialized = true;
  }

  /**
   * Applies desktop mouse or accelerated mobile touch look delta.
   * Drag right (+dx) turns RIGHT (+orbitYaw); drag up (-dy) looks UP (+fpPitch).
   */
  public applyLookDelta(
    dx: number,
    dy: number,
    opts?: { isTouch?: boolean; dt?: number; frictionScale?: number }
  ): void {
    const isTouch = Boolean(opts?.isTouch);
    const adsScale = this.aiming ? 0.55 : 1.0;
    const friction = opts?.frictionScale ?? 1.0;

    if (isTouch) {
      const dt = Math.max(0.008, opts?.dt ?? 1 / 60);
      const dist = Math.hypot(dx, dy);
      const speed = dist / dt;
      const k = 0.0046 * (1 + 0.55 * Math.min(1, speed / 1100)) * friction * adsScale;
      let dYaw = dx * k;
      let dPitch = -dy * k;
      const mag = Math.hypot(dYaw, dPitch);
      if (mag > 0.35) {
        const clampK = 0.35 / mag;
        dYaw *= clampK;
        dPitch *= clampK;
      }
      this.orbitYaw = wrapAngle(this.orbitYaw + dYaw);
      this.fpPitch = THREE.MathUtils.clamp(this.fpPitch + dPitch, -1.25, 1.25);
    } else {
      const sens = 0.0024 * adsScale;
      this.orbitYaw = wrapAngle(this.orbitYaw + dx * sens);
      this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dy * sens, -1.25, 1.25);
    }
  }

  /** Backward-compatible alias for look drag */
  public applyOrbitDelta(deltaX: number, deltaY: number): void {
    this.applyLookDelta(deltaX, deltaY, { isTouch: true });
  }

  public applyAimMagnetism(dYaw: number, dPitch: number): void {
    this.orbitYaw = wrapAngle(this.orbitYaw + dYaw);
    this.fpPitch = THREE.MathUtils.clamp(this.fpPitch + dPitch, -1.25, 1.25);
  }

  public triggerLandingDip(fallSpeed: number): void {
    this.dipVel += THREE.MathUtils.clamp(fallSpeed * 0.09, 0, 1.2);
  }

  public addRecoil(pitchRad: number, yawRad = 0): void {
    this.fpPitch = THREE.MathUtils.clamp(this.fpPitch + pitchRad * RECOIL_KEEP, -1.25, 1.25);
    this.orbitYaw = wrapAngle(this.orbitYaw + yawRad * RECOIL_KEEP);
    this.recoilP += pitchRad * (1 - RECOIL_KEEP);
    this.recoilY += yawRad * (1 - RECOIL_KEEP);
  }

  /**
   * Tilts the FP camera away from damage source and returns relative hit angle
   * (0 = straight ahead, +PI/2 = right) for the HUD directional damage arc.
   */
  public addDirectionalHit(
    amount: number,
    fromWorldPos: THREE.Vector3 | null | undefined,
    playerPos: THREE.Vector3
  ): number | null {
    this.addShake(THREE.MathUtils.clamp(amount / 90, 0.16, 0.48));
    if (!fromWorldPos) return null;
    const dx = fromWorldPos.x - playerPos.x;
    const dz = fromWorldPos.z - playerPos.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return null;

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);
    const rx = Math.cos(this.orbitYaw);
    const rz = Math.sin(this.orbitYaw);

    const lr = (dx * rx + dz * rz) / len;
    const lf = (dx * fx + dz * fz) / len;
    const angle = Math.atan2(lr, lf);
    const w = THREE.MathUtils.clamp(amount / 30, 0.35, 1.45);
    this.hitRoll += lr * HIT_ROLL * w;
    this.hitPitch += lf * HIT_PITCH * w;
    return angle;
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
    const halfW = this.mapWidth * 0.46;
    const halfD = this.mapDepth * 0.46;
    this.blueprintCenter.x = THREE.MathUtils.clamp(this.blueprintCenter.x, -halfW, halfW);
    this.blueprintCenter.z = THREE.MathUtils.clamp(this.blueprintCenter.z, -halfD, halfD);
  }

  /**
   * Live Hold-to-Watch Hero Crane: smoothly cranes above the Hero's moving 3D position
   * and holds as long as the player holds A/B (or 1/2), returning smoothly to FP on release!
   */
  public startHeroCraneWatch(
    getPos: () => THREE.Vector3 | null,
    minDuration = 0.65,
    onEnd?: () => void
  ): void {
    const p = getPos();
    if (p) this.heroCraneLastPos.copy(p);
    this.heroCraneGetter = getPos;
    this.heroCraneActive = true;
    this.heroCraneHeld = true;
    this.heroCraneElapsed = 0;
    this.heroCraneMinDuration = Math.max(0.2, minDuration);
    this.onHeroCraneEnd = onEnd ?? null;
  }

  public endHeroCraneWatch(): void {
    this.heroCraneHeld = false;
  }

  public stopHeroCraneImmediate(): void {
    if (!this.heroCraneActive) return;
    this.heroCraneActive = false;
    this.heroCraneHeld = false;
    const cb = this.onHeroCraneEnd;
    this.onHeroCraneEnd = null;
    cb?.();
  }

  public isHeroCraneActive(): boolean {
    return this.heroCraneActive;
  }

  public triggerGoCinematic(targetPos: THREE.Vector3, duration = 1.2, onEnd?: () => void): void {
    this.goCinematicActive = true;
    this.goCinematicTimer = 0;
    this.goCinematicDuration = Math.max(0.4, duration);
    this.goCinematicTarget.copy(targetPos);
    this.onGoCinematicEnd = onEnd ?? null;
  }

  public skipGoCinematic(): void {
    if (this.heroCraneActive) {
      this.stopHeroCraneImmediate();
    }
    if (!this.goCinematicActive) return;
    this.goCinematicActive = false;
    const cb = this.onGoCinematicEnd;
    this.onGoCinematicEnd = null;
    cb?.();
  }

  public isGoCinematicActive(): boolean {
    return this.goCinematicActive || this.heroCraneActive;
  }

  public addShake(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.shakeIntensity = Math.min(1.0, this.shakeIntensity + amount);
  }

  public setAimMode(aiming: boolean): void {
    this.aiming = aiming;
  }

  public setLensMode(active: boolean): void {
    this.lensActive = active;
  }

  public startCaptureSweep(centerX: number, centerZ: number, duration = 2.8): void {
    this.captureSweepCenter.set(centerX, 0, centerZ);
    this.captureSweepDuration = duration;
    this.captureSweepTimer = duration;
    // Zero residual combat recoil/flinch so frame 1 of the capture orbit is rock steady.
    this.shakeIntensity = 0;
    this.recoilP = 0;
    this.recoilY = 0;
    this.hitPitch = 0;
    this.hitRoll = 0;
    // Capture exact current camera pose so entry onto the orbit is cubic-smoothstepped with ZERO jitter!
    this.captureStartPos.copy(this.currentPos);
    this.captureStartLook.copy(this.currentLook);
    this.captureStartYaw = this.orbitYaw;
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

  public addPunch(amount = 0.6): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.recoilP += amount * 0.04;
    this.addShake(amount * 0.25);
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

  public getPitch(): number {
    return this.fpPitch;
  }

  public getForwardVector(out: THREE.Vector3): THREE.Vector3 {
    const cp = Math.cos(this.fpPitch);
    return out.set(Math.sin(this.orbitYaw) * cp, Math.sin(this.fpPitch), -Math.cos(this.orbitYaw) * cp).normalize();
  }

  public getEyeHeight(): number {
    return this.eyeHeight;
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
    postureOrCrouch: CameraPosture | boolean = false,
    isTouchMode = false,
    isGrounded = true
  ): void {
    const step = Math.min(Math.max(dt, 0.0001), 0.1);
    const posture: CameraPosture =
      typeof postureOrCrouch === 'boolean' ? (postureOrCrouch ? 'crouch' : 'stand') : postureOrCrouch;

    if (!this.initialized) {
      this.snapToPlayer(playerPos, this.orbitYaw, posture === 'crouch');
    }

    const blendRate = 1 - Math.exp(-12 * step);
    this.crouchBlend += ((posture === 'crouch' ? 1 : 0) - this.crouchBlend) * blendRate;
    this.proneBlend += ((posture === 'prone' ? 1 : 0) - this.proneBlend) * blendRate;
    this.sprintBlend += ((posture === 'sprint' ? 1 : 0) - this.sprintBlend) * blendRate;
    this.diveBlend += ((posture === 'dive' ? 1 : 0) - this.diveBlend) * (1 - Math.exp(-16 * step));
    this.aimBlend += ((this.aiming ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-15 * step));
    this.lensBlend += ((this.lensActive ? 1 : 0) - this.lensBlend) * (1 - Math.exp(-13 * step));
    this.deadBlend += ((mode === 'defeat' ? 1 : 0) - this.deadBlend) * (1 - Math.exp(-3.2 * step));

    // Spring decays
    const recDecay = Math.exp(-RECOIL_RECOVER * step);
    this.recoilP *= recDecay;
    this.recoilY *= recDecay;
    const hitDecay = Math.exp(-HIT_RECOVER * step);
    this.hitRoll *= hitDecay;
    this.hitPitch *= hitDecay;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - step * 1.8);
    this.shakeTime += step;

    // Landing dip spring
    const dipAcc = -DIP_K * this.dip - DIP_DAMP * this.dipVel;
    this.dipVel += dipAcc * step;
    this.dip = THREE.MathUtils.clamp(this.dip + this.dipVel * step, -0.05, DIP_MAX);

    // Distance walked (for subtle FP head bob & footsteps)
    if (!this.hasLastPlayer) {
      this.lastPlayerX = playerPos.x;
      this.lastPlayerZ = playerPos.z;
      this.hasLastPlayer = true;
    }
    const walked = Math.hypot(playerPos.x - this.lastPlayerX, playerPos.z - this.lastPlayerZ);
    this.lastPlayerX = playerPos.x;
    this.lastPlayerZ = playerPos.z;
    const moveSpeed = step > 0.0001 ? walked / step : 0;
    this.steppedThisFrame = false;

    const isFp = this.isFirstPersonActive(mode);

    if (isFp) {
      // Smooth eye height: stand=1.62, crouch=0.92, dive/slide=0.56, prone=0.42, dead=0.35
      let targetEye = 1.62;
      targetEye = THREE.MathUtils.lerp(targetEye, 0.92, this.crouchBlend);
      targetEye = THREE.MathUtils.lerp(targetEye, 0.56, this.diveBlend);
      targetEye = THREE.MathUtils.lerp(targetEye, 0.42, this.proneBlend);
      targetEye = THREE.MathUtils.lerp(targetEye, 0.35, this.deadBlend);
      this.eyeHeight += (targetEye - this.eyeHeight) * (1 - Math.exp(-13 * step));

      // Head bob scaled down in crouch/prone/ADS/lens
      const targetBob = isGrounded ? Math.min(1, moveSpeed / 4.8) : 0;
      this.bobStrength += (targetBob - this.bobStrength) * (1 - Math.exp(-10 * step));
      const strideLen = posture === 'sprint' ? STEP_LEN_SPRINT : STEP_LEN;
      this.bobPhase += (walked * Math.PI) / strideLen;
      const stepIdx = Math.floor(this.bobPhase / Math.PI);
      if (stepIdx !== this.lastStepIndex && moveSpeed > 0.8 && isGrounded) {
        this.steppedThisFrame = true;
      }
      this.lastStepIndex = stepIdx;

      const zoomDamp = 1 - Math.max(this.aimBlend, this.lensBlend) * 0.92;
      const bobMod =
        this.bobStrength *
        (posture === 'sprint' ? 1.25 : posture === 'prone' ? 0.25 : posture === 'crouch' ? 0.45 : 1.0) *
        zoomDamp;
      const bobY = -BOB_Y * bobMod * Math.abs(Math.sin(this.bobPhase));
      const bobX = BOB_X * bobMod * Math.sin(this.bobPhase * 0.5);
      const bobRoll = BOB_ROLL * bobMod * Math.sin(this.bobPhase * 0.5);

      const sh = this.shakeIntensity * this.shakeIntensity * 0.028;
      const n1 = Math.sin(this.shakeTime * 23) * 0.5 + Math.sin(this.shakeTime * 31 + 1.3) * 0.3;
      const n2 = Math.sin(this.shakeTime * 19 + 0.7) * 0.5 + Math.sin(this.shakeTime * 29 + 2.1) * 0.3;
      const n3 = Math.sin(this.shakeTime * 17 + 1.1) * 0.5 + Math.sin(this.shakeTime * 37 + 0.4) * 0.3;

      const rx = Math.cos(this.orbitYaw);
      const rz = Math.sin(this.orbitYaw);
      this.currentPos.set(
        playerPos.x + rx * bobX,
        playerPos.y + this.eyeHeight + bobY - this.dip,
        playerPos.z + rz * bobX
      );

      this.camera.position.copy(this.currentPos);
      this.camera.rotation.order = 'YXZ';
      const finalPitch = THREE.MathUtils.clamp(this.fpPitch + this.recoilP + this.hitPitch + sh * n1, -1.32, 1.32);
      const finalYaw = -(this.orbitYaw + this.recoilY + sh * n2);
      const finalRoll = bobRoll + this.hitRoll + sh * 0.65 * n3 + this.deadBlend * 0.42;
      this.camera.rotation.set(finalPitch, finalYaw, finalRoll);

      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);
      this.currentLook.set(
        this.currentPos.x + fx * 10,
        this.currentPos.y + Math.sin(finalPitch) * 10,
        this.currentPos.z + fz * 10
      );

      // Zero sprint FOV kick on touch (prevents auto-sprint pumping); binoculars zoom smoothly to 30°
      const sprintFov = isTouchMode ? 0 : this.sprintBlend * 4.0;
      const aimFov = THREE.MathUtils.lerp(this.baseFov + sprintFov, 44, this.aimBlend);
      const desiredFov = THREE.MathUtils.lerp(aimFov, 30, this.lensBlend);
      const nextFov = this.currentFov + (desiredFov - this.currentFov) * (1 - Math.exp(-13 * step));
      if (Math.abs(nextFov - this.currentFov) > 0.02) {
        this.currentFov = nextFov;
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      this.wasNonFp = false;
      return;
    }

    // Non-FP Tactical / Cinematic Modes (Hold-to-Watch Hero Crane, Blueprint, Tactical Pause, Smooth Capture Orbit)
    let dampSpeed = 10.5;
    let desiredFov = 54;
    let directPose = false;

    if (this.heroCraneActive) {
      this.heroCraneElapsed += step;
      const livePos = this.heroCraneGetter?.() ?? null;
      if (livePos) {
        this.heroCraneLastPos.copy(livePos);
      }

      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);
      const target = this.heroCraneLastPos;
      // Overhead tactical crane smoothly tracking the Hero's live 3D movement!
      this.desiredPos.set(target.x - fx * 12.5, target.y + 16.5, target.z - fz * 12.5);
      this.desiredLook.set(target.x + fx * 1.4, target.y + 1.0, target.z + fz * 1.4);
      desiredFov = 56;
      dampSpeed = 7.5;

      // Release crane once player lets go AND minimum preview time passed
      if (!this.heroCraneHeld && this.heroCraneElapsed >= this.heroCraneMinDuration) {
        this.heroCraneActive = false;
        const cb = this.onHeroCraneEnd;
        this.onHeroCraneEnd = null;
        cb?.();
      }
    } else if (this.goCinematicActive) {
      this.goCinematicTimer += step;
      const t = Math.min(1, this.goCinematicTimer / this.goCinematicDuration);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const cranePeak = Math.sin(ease * Math.PI);

      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);
      const midX = THREE.MathUtils.lerp(playerPos.x, this.goCinematicTarget.x, cranePeak * 0.72);
      const midZ = THREE.MathUtils.lerp(playerPos.z, this.goCinematicTarget.z, cranePeak * 0.72);
      const craneHeight = THREE.MathUtils.lerp(6.5, 22.0, cranePeak);
      const craneBack = THREE.MathUtils.lerp(7.5, 18.0, cranePeak);

      this.desiredPos.set(midX - fx * craneBack, craneHeight, midZ - fz * craneBack);
      this.desiredLook.set(
        THREE.MathUtils.lerp(playerPos.x, this.goCinematicTarget.x, cranePeak * 0.9),
        1.0,
        THREE.MathUtils.lerp(playerPos.z, this.goCinematicTarget.z, cranePeak * 0.9)
      );
      desiredFov = 58 + cranePeak * 5;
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
        this.blueprintCenter.z + this.blueprintHeight * 0.18
      );
      this.desiredLook.set(this.blueprintCenter.x, 0, this.blueprintCenter.z);
      desiredFov = 50;
      dampSpeed = 11.0;
    } else if (mode === 'tactical_pause') {
      const fx = Math.sin(this.orbitYaw);
      const fz = -Math.cos(this.orbitYaw);
      this.desiredPos.set(playerPos.x - fx * 15.0, playerPos.y + 20.5, playerPos.z - fz * 15.0);
      this.desiredLook.set(playerPos.x + fx * 3.0, playerPos.y + 0.6, playerPos.z + fz * 3.0);
      desiredFov = 54;
      dampSpeed = 10.5;
    } else if (this.captureSweepTimer > 0) {
      this.captureSweepTimer = Math.max(0, this.captureSweepTimer - step);
      const elapsed = this.captureSweepDuration - this.captureSweepTimer;
      const progress = Math.min(1, elapsed / Math.max(0.1, this.captureSweepDuration));
      // Smooth cubic ease-in onto the orbital circle over the first 1.0s — ZERO damped-chase jitter!
      const u = Math.min(1, elapsed / 1.0);
      const smoothEntry = u * u * (3 - 2 * u);

      const angle = this.captureStartYaw + progress * 1.25;
      const sweepRadius = 27 + Math.sin(progress * Math.PI) * 5.5;
      const sweepHeight = 21 + Math.sin(progress * Math.PI) * 6.5;

      const orbitX = this.captureSweepCenter.x - Math.sin(angle) * sweepRadius;
      const orbitZ = this.captureSweepCenter.z + Math.cos(angle) * sweepRadius;

      this.currentPos.set(
        THREE.MathUtils.lerp(this.captureStartPos.x, orbitX, smoothEntry),
        THREE.MathUtils.lerp(this.captureStartPos.y, sweepHeight, smoothEntry),
        THREE.MathUtils.lerp(this.captureStartPos.z, orbitZ, smoothEntry)
      );
      this.currentLook.set(
        THREE.MathUtils.lerp(this.captureStartLook.x, this.captureSweepCenter.x, smoothEntry),
        THREE.MathUtils.lerp(this.captureStartLook.y, 1.2, smoothEntry),
        THREE.MathUtils.lerp(this.captureStartLook.z, this.captureSweepCenter.z, smoothEntry)
      );
      desiredFov = THREE.MathUtils.lerp(this.baseFov, 56, smoothEntry);
      directPose = true;
    }

    if (!this.wasNonFp) {
      this.wasNonFp = true;
    }

    if (!directPose) {
      const alpha = 1 - Math.exp(-dampSpeed * step);
      this.currentPos.lerp(this.desiredPos, alpha);
      this.currentLook.lerp(this.desiredLook, alpha);
    }

    const nextFov = this.currentFov + (desiredFov - this.currentFov) * (1 - Math.exp(-10 * step));
    if (Math.abs(nextFov - this.currentFov) > 0.02) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
