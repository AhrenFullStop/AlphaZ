import * as THREE from 'three';
import type { MissionPhase } from '../types';

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export type CameraPosture = 'stand' | 'crouch' | 'sprint' | 'dive';

/**
 * Split-perspective camera rig for ALPHA Z:
 * - 'third_person': Over-the-shoulder MGSV/Far Cry 3 follow supporting crouch (low tight),
 *   sprint (dynamic wider FOV), dive (low action angle), verticality (rooftop/watchtower
 *   high-ground survey), and visceral bite FOV punch.
 * - 'blueprint': High top-down Clash-of-Clans tactical view with 1-finger pan & pinch/wheel zoom.
 * - 'tactical_pause': Mid-height angled tactical view during 10% slow-mo.
 * - 'go_cinematic': 1.2s half-crane whip-pan onto Go-Code breach targets.
 * - `worldToScreen(worldPos)`: Projects 3D world intel pins onto viewport (0..1, 0..1).
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private mapWidth: number;
  private mapDepth: number;

  // Third-person orbit & posture state (orbitYaw = 0 faces North / -Z into compound)
  private orbitYaw = 0;
  private orbitPitch = 0.18;
  private readonly baseFov = 52;
  private currentFov = 52;

  private crouchBlend = 1;
  private sprintBlend = 0;
  private diveBlend = 0;
  private elevationBlend = 0;
  private aimBlend = 0;
  private aiming = false;
  private captureSweepTimer = 0;
  private captureSweepDuration = 3.2;
  private readonly captureSweepCenter = new THREE.Vector3();

  // Visceral bite FOV/zoom punch
  private punchIntensity = 0;

  // Blueprint pan/zoom state
  private blueprintCenter = new THREE.Vector3(0, 0, 0);
  private blueprintHeight = 48;
  private minBlueprintHeight = 16;
  private maxBlueprintHeight = 86;

  // Current smoothed camera position & lookAt target
  private readonly currentPos = new THREE.Vector3(0, 4, 22);
  private readonly currentLook = new THREE.Vector3(0, 1.0, 12);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private initialized = false;

  // 1.2s Half-Crane Go-Code cinematic state
  private goCinematicActive = false;
  private goCinematicTimer = 0;
  private goCinematicDuration = 1.2;
  private readonly goCinematicTarget = new THREE.Vector3();
  private onGoCinematicEnd: (() => void) | null = null;

  // Trauma-based camera shake
  private shakeIntensity = 0;
  private shakeTime = 0;

  // Reusable scratch objects (zero per-frame GC allocations)
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly shakeOffset = new THREE.Vector3();
  private readonly projScratch = new THREE.Vector3();

  constructor(aspect = 16 / 9, mapWidth = 64, mapDepth = 52) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, Math.max(0.2, aspect), 0.25, 520);
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.recomputeZoomLimits();
  }

  private recomputeZoomLimits(): void {
    const maxSpan = Math.max(this.mapWidth, this.mapDepth);
    this.minBlueprintHeight = 16;
    this.maxBlueprintHeight = Math.max(64, maxSpan * 1.25);
    this.blueprintHeight = THREE.MathUtils.clamp(
      maxSpan * 0.98,
      this.minBlueprintHeight,
      this.maxBlueprintHeight
    );
  }

  public setMapBounds(mapWidth: number, mapDepth: number): void {
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.recomputeZoomLimits();
    this.clampBlueprintCenter();
  }

  public snapToPlayer(playerPos: THREE.Vector3, yaw = 0, isCrouching = true): void {
    this.orbitYaw = yaw;
    this.orbitPitch = 0.08;
    this.crouchBlend = isCrouching ? 1 : 0;
    this.sprintBlend = 0;
    this.diveBlend = 0;
    this.elevationBlend = playerPos.y > 1.2 ? 1 : 0;

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);
    const rx = Math.cos(this.orbitYaw);
    const rz = Math.sin(this.orbitYaw);

    const dist = THREE.MathUtils.lerp(7.0, 5.5, this.crouchBlend);
    const height = THREE.MathUtils.lerp(4.3, 3.0, this.crouchBlend);
    const shoulder = THREE.MathUtils.lerp(0.48, 0.56, this.crouchBlend);
    const lookY = THREE.MathUtils.lerp(1.15, 0.80, this.crouchBlend);

    this.currentPos.set(
      playerPos.x - fx * dist + rx * shoulder,
      playerPos.y + height,
      playerPos.z - fz * dist + rz * shoulder
    );
    this.currentLook.set(
      playerPos.x + fx * 2.9 + rx * 0.22,
      playerPos.y + lookY,
      playerPos.z + fz * 2.9 + rz * 0.22
    );
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.initialized = true;
  }

  public applyOrbitDelta(deltaX: number, deltaY: number): void {
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    const yawSens = 0.0058;
    const pitchSens = 0.0038;
    this.orbitYaw += deltaX * yawSens;
    if (this.orbitYaw > Math.PI * 2) this.orbitYaw -= Math.PI * 2;
    else if (this.orbitYaw < -Math.PI * 2) this.orbitYaw += Math.PI * 2;

    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * pitchSens, -0.18, 0.36);
  }

  public setBlueprintCenter(x: number, z: number): void {
    this.blueprintCenter.set(x, 0, z);
    this.clampBlueprintCenter();
  }

  public panBlueprint(dx: number, dz: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
    const scale = this.blueprintHeight * 0.0021;
    this.blueprintCenter.x -= dx * scale;
    this.blueprintCenter.z -= dz * scale;
    this.clampBlueprintCenter();
  }

  public zoomBlueprint(deltaScale: number): void {
    if (!Number.isFinite(deltaScale)) return;
    const factor = 1 - THREE.MathUtils.clamp(deltaScale, -0.5, 0.5);
    this.blueprintHeight = THREE.MathUtils.clamp(
      this.blueprintHeight * factor,
      this.minBlueprintHeight,
      this.maxBlueprintHeight
    );
    this.clampBlueprintCenter();
  }

  private clampBlueprintCenter(): void {
    const halfW = this.mapWidth * 0.46;
    const halfD = this.mapDepth * 0.46;
    this.blueprintCenter.x = THREE.MathUtils.clamp(this.blueprintCenter.x, -halfW, halfW);
    this.blueprintCenter.z = THREE.MathUtils.clamp(this.blueprintCenter.z, -halfD, halfD);
  }

  public triggerGoCinematic(
    targetPos: THREE.Vector3,
    duration = 1.2,
    onComplete?: () => void
  ): void {
    this.goCinematicTarget.set(targetPos.x, 0.8, targetPos.z);
    this.goCinematicDuration = Math.max(0.4, duration);
    this.goCinematicTimer = 0;
    this.goCinematicActive = true;
    this.onGoCinematicEnd = onComplete ?? null;
  }

  public skipGoCinematic(): void {
    if (!this.goCinematicActive) return;
    this.goCinematicActive = false;
    this.goCinematicTimer = 0;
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

  /**
   * Brief visceral FOV/zoom kick on Far Cry 3 Bite takedowns!
   */
  public setAimMode(aiming: boolean): void {
    this.aiming = aiming;
  }

  public startCaptureSweep(centerX: number, centerZ: number, duration = 3.2): void {
    this.captureSweepCenter.set(centerX, 0, centerZ);
    this.captureSweepDuration = duration;
    this.captureSweepTimer = duration;
  }

  public isCaptureSweeping(): boolean {
    return this.captureSweepTimer > 0;
  }

  public addPunch(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.punchIntensity = Math.min(1.0, this.punchIntensity + amount);
  }

  /**
   * Projects a 3D world position onto normalized viewport coordinates (0..1, 0..1)
   * for persistent Scanned Intel Pins in Blueprint & Tactical Pause!
   */
  public worldToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
    this.projScratch.copy(worldPos).project(this.camera);

    const visible =
      this.projScratch.z >= -1 &&
      this.projScratch.z <= 1 &&
      this.projScratch.x >= -1.04 &&
      this.projScratch.x <= 1.04 &&
      this.projScratch.y >= -1.04 &&
      this.projScratch.y <= 1.04;

    return {
      x: (this.projScratch.x + 1) * 0.5,
      y: (1 - this.projScratch.y) * 0.5,
      visible,
    };
  }

  public screenToGround(ndcX: number, ndcY: number): THREE.Vector3 | null {
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
    this.camera.updateMatrixWorld();
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(GROUND_PLANE, hit);
    return ok ? hit : null;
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
    const posture: CameraPosture =
      typeof postureOrCrouch === 'boolean'
        ? postureOrCrouch
          ? 'crouch'
          : 'stand'
        : postureOrCrouch;

    if (!this.initialized) {
      this.snapToPlayer(playerPos, this.orbitYaw, posture === 'crouch');
    }

    // Smoothly blend posture & high-ground elevation weights
    const blendAlpha = 1 - Math.exp(-9.0 * step);
    this.crouchBlend += ((posture === 'crouch' ? 1 : 0) - this.crouchBlend) * blendAlpha;
    this.sprintBlend += ((posture === 'sprint' ? 1 : 0) - this.sprintBlend) * blendAlpha;
    this.diveBlend += ((posture === 'dive' ? 1 : 0) - this.diveBlend) * (1 - Math.exp(-13.0 * step));

    const elevTarget = THREE.MathUtils.clamp((playerPos.y - 0.6) / 3.0, 0, 1);
    this.elevationBlend += (elevTarget - this.elevationBlend) * (1 - Math.exp(-5.0 * step));

    // Decay bite FOV punch smoothly
    if (this.punchIntensity > 0.002) {
      this.punchIntensity = Math.max(0, this.punchIntensity - step * 3.4);
    } else {
      this.punchIntensity = 0;
    }

    if (this.goCinematicActive) {
      this.goCinematicTimer += step;
      if (this.goCinematicTimer >= this.goCinematicDuration) {
        this.skipGoCinematic();
      }
    }

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);

    let dampSpeed = 8.5;
    let desiredFov = this.baseFov;

    if (mode === 'blueprint') {
      const zTiltOffset = this.blueprintHeight * 0.14;
      this.desiredPos.set(
        this.blueprintCenter.x,
        this.blueprintHeight,
        this.blueprintCenter.z + zTiltOffset
      );
      this.desiredLook.set(this.blueprintCenter.x, 0, this.blueprintCenter.z);
      dampSpeed = 7.5;
    } else if (mode === 'tactical_pause') {
      this.desiredPos.set(
        playerPos.x - fx * 11.5,
        playerPos.y + 18.5,
        playerPos.z - fz * 11.5
      );
      this.desiredLook.set(
        playerPos.x + fx * 3.0,
        playerPos.y + 0.5,
        playerPos.z + fz * 3.0
      );
      dampSpeed = 8.0;
    } else if (mode === 'go_cinematic' && this.goCinematicActive) {
      const t = Math.min(1, this.goCinematicTimer / this.goCinematicDuration);
      const whip = 1 - Math.pow(1 - Math.min(1, t * 2.2), 3);
      const craneHeight = THREE.MathUtils.lerp(10.0, 14.0, whip);
      const craneBack = THREE.MathUtils.lerp(8.0, 10.8, whip);

      this.desiredLook.copy(this.goCinematicTarget);
      this.desiredPos.set(
        this.goCinematicTarget.x - fx * craneBack * 0.65,
        craneHeight,
        this.goCinematicTarget.z + craneBack
      );
      dampSpeed = 10.5;
    } else {
      // Zoomed-out dramatic capture crane sweep over liberated outpost!
      if (this.captureSweepTimer > 0) {
        this.captureSweepTimer = Math.max(0, this.captureSweepTimer - step);
        const progress = 1 - this.captureSweepTimer / Math.max(0.1, this.captureSweepDuration);
        const angle = this.orbitYaw + progress * 1.15;
        const sweepRadius = 21 + Math.sin(progress * Math.PI) * 7;
        const sweepHeight = 16 + Math.sin(progress * Math.PI) * 8;
        this.desiredPos.set(
          this.captureSweepCenter.x - Math.sin(angle) * sweepRadius,
          sweepHeight,
          this.captureSweepCenter.z + Math.cos(angle) * sweepRadius
        );
        this.desiredLook.set(this.captureSweepCenter.x, 1.4, this.captureSweepCenter.z);
        desiredFov = 54;
        dampSpeed = 4.2;
      } else {
      // Smooth FPS aim blend
      this.aimBlend += ((this.aiming ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-14 * step));

      // Third-person camera: slightly more zoomed-out & tilted down for tactical clarity
      let baseDist = 8.9;
      let baseHeight = 5.7;
      let shoulder = 0.44;
      let lookY = 1.05;
      let lookAhead = 2.5;

      // Crouch: slightly tighter but still clear overhead readability
      baseDist = THREE.MathUtils.lerp(baseDist, 7.5, this.crouchBlend);
      baseHeight = THREE.MathUtils.lerp(baseHeight, 4.5, this.crouchBlend);
      shoulder = THREE.MathUtils.lerp(shoulder, 0.52, this.crouchBlend);
      lookY = THREE.MathUtils.lerp(lookY, 0.82, this.crouchBlend);
      lookAhead = THREE.MathUtils.lerp(lookAhead, 2.8, this.crouchBlend);

      // Sprint: slightly wider dynamic chase angle
      baseDist = THREE.MathUtils.lerp(baseDist, 7.8, this.sprintBlend);
      baseHeight = THREE.MathUtils.lerp(baseHeight, 4.1, this.sprintBlend);
      shoulder = THREE.MathUtils.lerp(shoulder, 0.40, this.sprintBlend);
      lookAhead = THREE.MathUtils.lerp(lookAhead, 3.4, this.sprintBlend);

      // Dive: dramatic low action angle
      baseDist = THREE.MathUtils.lerp(baseDist, 5.1, this.diveBlend);
      baseHeight = THREE.MathUtils.lerp(baseHeight, 2.1, this.diveBlend);
      lookY = THREE.MathUtils.lerp(lookY, 0.52, this.diveBlend);

      // High-ground survey (rooftops & watchtowers): pull slightly wider to survey the outpost!
      baseDist += this.elevationBlend * 2.1;
      baseHeight += this.elevationBlend * 1.65;
      lookAhead += this.elevationBlend * 1.4;

      // FPS Scope / Over-the-Shoulder Aim mode
      baseDist = THREE.MathUtils.lerp(baseDist, 2.05, this.aimBlend);
      baseHeight = THREE.MathUtils.lerp(baseHeight, 1.78, this.aimBlend);
      shoulder = THREE.MathUtils.lerp(shoulder, 0.68, this.aimBlend);
      lookY = THREE.MathUtils.lerp(lookY, 1.42, this.aimBlend);
      lookAhead = THREE.MathUtils.lerp(lookAhead, 14.0, this.aimBlend);

      // Visceral bite punch pull-in
      baseDist -= this.punchIntensity * 1.15;

      const pitchHeightOffset = this.orbitPitch * 3.2;
      const distScale = 1 - this.orbitPitch * 0.24;
      const dist = Math.max(3.6, baseDist * distScale);
      const height = Math.max(1.85, baseHeight + pitchHeightOffset);

      const rx = Math.cos(this.orbitYaw);
      const rz = Math.sin(this.orbitYaw);

      this.desiredPos.set(
        playerPos.x - fx * dist + rx * shoulder,
        playerPos.y + height,
        playerPos.z - fz * dist + rz * shoulder
      );
      this.desiredLook.set(
        playerPos.x + fx * lookAhead + rx * 0.24,
        playerPos.y + lookY - this.orbitPitch * 0.75 - this.elevationBlend * 0.35,
        playerPos.z + fz * lookAhead + rz * 0.24
      );

      desiredFov =
        THREE.MathUtils.lerp(
          this.baseFov +
            this.sprintBlend * 5.2 +
            this.elevationBlend * 3.8 -
            this.punchIntensity * 7.5,
          36,
          this.aimBlend
        );
      dampSpeed = this.aiming ? 15.0 : 10.0;
      }
    }

    const alpha = 1 - Math.exp(-dampSpeed * step);
    this.currentPos.lerp(this.desiredPos, alpha);
    this.currentLook.lerp(this.desiredLook, alpha);

    // Smoothly update FOV when changed
    const nextFov = this.currentFov + (desiredFov - this.currentFov) * (1 - Math.exp(-12 * step));
    if (Math.abs(nextFov - this.currentFov) > 0.02) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Apply decaying trauma camera shake
    this.shakeOffset.set(0, 0, 0);
    if (this.shakeIntensity > 0.002) {
      this.shakeTime += step * 48;
      const mag = this.shakeIntensity * this.shakeIntensity * 0.55;
      this.shakeOffset.set(
        Math.sin(this.shakeTime * 1.17) * mag,
        Math.cos(this.shakeTime * 1.63) * mag * 0.7,
        Math.sin(this.shakeTime * 0.91 + 1.4) * mag
      );
      this.shakeIntensity = Math.max(0, this.shakeIntensity - step * 2.3);
    }

    this.camera.position.copy(this.currentPos).add(this.shakeOffset);
    this.camera.lookAt(
      this.currentLook.x + this.shakeOffset.x * 0.35,
      this.currentLook.y + this.shakeOffset.y * 0.35,
      this.currentLook.z + this.shakeOffset.z * 0.35
    );
  }
}
