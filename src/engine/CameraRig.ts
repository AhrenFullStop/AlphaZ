import * as THREE from 'three';
import type { MissionPhase } from '../types';

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * Split-perspective camera rig for ALPHA Z:
 * - 'third_person': Smooth over-the-shoulder follow behind Alpha Z with yaw orbit, pitch clamp,
 *   and unmistakable low-slung stealth crouch framing matching 01_scout_lighting_keyart.jpg
 * - 'blueprint': High top-down tactical view sized for large strongholds (up to 80x62)
 *   with 1-finger pan & pinch/wheel zoom clamped to map bounds
 * - 'tactical_pause': Mid-height angled view over Alpha Z & surrounding compound during 10% slow-mo
 * - 'go_cinematic': 1.2-second dramatic half-crane whip-pan onto Go-Code breach targets
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private mapWidth: number;
  private mapDepth: number;

  // Third-person orbit & crouch-framing state (orbitYaw = 0 faces North / -Z into compound)
  private orbitYaw = 0;
  private orbitPitch = 0.08;
  private crouchBlend = 1; // Missions start crouched in stealth

  // Standing vs crouching 3rd-person camera offsets
  private readonly standDistance = 7.2;
  private readonly standHeight = 4.5;
  private readonly standShoulder = 0.48;

  private readonly crouchDistance = 5.6;
  private readonly crouchHeight = 3.1;
  private readonly crouchShoulder = 0.55;

  // Blueprint pan/zoom state
  private blueprintCenter = new THREE.Vector3(0, 0, 0);
  private blueprintHeight = 46;
  private minBlueprintHeight = 16;
  private maxBlueprintHeight = 82;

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

  // Reusable raycaster & scratch vectors (zero per-frame GC churn)
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly shakeOffset = new THREE.Vector3();

  constructor(aspect = 16 / 9, mapWidth = 64, mapDepth = 52) {
    this.camera = new THREE.PerspectiveCamera(52, Math.max(0.2, aspect), 0.25, 280);
    this.mapWidth = Math.max(16, mapWidth);
    this.mapDepth = Math.max(16, mapDepth);
    this.recomputeZoomLimits();
  }

  private recomputeZoomLimits(): void {
    const maxSpan = Math.max(this.mapWidth, this.mapDepth);
    this.minBlueprintHeight = 16;
    // Generous altitude headroom so 64x52..80x62 strongholds frame cleanly from top-down
    this.maxBlueprintHeight = Math.max(60, maxSpan * 1.22);
    this.blueprintHeight = THREE.MathUtils.clamp(
      maxSpan * 0.96,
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

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);
    const rx = Math.cos(this.orbitYaw);
    const rz = Math.sin(this.orbitYaw);

    const dist = THREE.MathUtils.lerp(this.standDistance, this.crouchDistance, this.crouchBlend);
    const height = THREE.MathUtils.lerp(this.standHeight, this.crouchHeight, this.crouchBlend);
    const shoulder = THREE.MathUtils.lerp(this.standShoulder, this.crouchShoulder, this.crouchBlend);
    const lookY = THREE.MathUtils.lerp(1.15, 0.82, this.crouchBlend);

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

    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * pitchSens, -0.18, 0.34);
  }

  public setBlueprintCenter(x: number, z: number): void {
    this.blueprintCenter.set(x, 0, z);
    this.clampBlueprintCenter();
  }

  /**
   * 1-finger drag pan in Blueprint mode. Expects screen-space pixel deltas (dx, dy)
   * and maps them intuitively so dragging right pulls the map right.
   */
  public panBlueprint(dx: number, dz: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
    const scale = this.blueprintHeight * 0.0021;
    this.blueprintCenter.x -= dx * scale;
    this.blueprintCenter.z -= dz * scale;
    this.clampBlueprintCenter();
  }

  /**
   * Pinch/wheel zoom in Blueprint mode. Positive deltaScale zooms IN (lower height).
   */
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
    const halfW = this.mapWidth * 0.45;
    const halfD = this.mapDepth * 0.45;
    this.blueprintCenter.x = THREE.MathUtils.clamp(this.blueprintCenter.x, -halfW, halfW);
    this.blueprintCenter.z = THREE.MathUtils.clamp(this.blueprintCenter.z, -halfD, halfD);
  }

  /**
   * Triggers the signature 1.2-second dramatic half-crane whip-pan toward a breaching entry zone.
   */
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
   * Raycasts normalized device coordinates (-1..1) onto the y=0 ground plane
   * for crisp Blueprint order placement & Tactical Pause horde re-routing.
   */
  public screenToGround(ndcX: number, ndcY: number): THREE.Vector3 | null {
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
    this.camera.updateMatrixWorld();
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(GROUND_PLANE, hit);
    return ok ? hit : null;
  }

  /**
   * Returns current camera forward yaw angle (radians) where 0 = North (-Z), +PI/2 = East (+X).
   */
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
    isCrouching = false
  ): void {
    const step = Math.min(Math.max(dt, 0.0001), 0.1);

    if (!this.initialized) {
      this.snapToPlayer(playerPos, this.orbitYaw, isCrouching);
    }

    // Smoothly blend third-person crouch camera drop & tighter shoulder framing
    const targetCrouch = isCrouching ? 1 : 0;
    this.crouchBlend += (targetCrouch - this.crouchBlend) * (1 - Math.exp(-8.5 * step));

    // Advance Go-Code cinematic timer
    if (this.goCinematicActive) {
      this.goCinematicTimer += step;
      if (this.goCinematicTimer >= this.goCinematicDuration) {
        this.skipGoCinematic();
      }
    }

    const fx = Math.sin(this.orbitYaw);
    const fz = -Math.cos(this.orbitYaw);

    let dampSpeed = 8.5;

    if (mode === 'blueprint') {
      // Smooth crane-up to high top-down tactical view with subtle Z tilt for crisp 3D depth
      const zTiltOffset = this.blueprintHeight * 0.14;
      this.desiredPos.set(
        this.blueprintCenter.x,
        this.blueprintHeight,
        this.blueprintCenter.z + zTiltOffset
      );
      this.desiredLook.set(this.blueprintCenter.x, 0, this.blueprintCenter.z);
      dampSpeed = 7.2;
    } else if (mode === 'tactical_pause') {
      // Mid-height angled tactical view over Alpha Z & surrounding yard
      this.desiredPos.set(
        playerPos.x - fx * 11.5,
        18.5,
        playerPos.z - fz * 11.5
      );
      this.desiredLook.set(
        playerPos.x + fx * 3.0,
        0.5,
        playerPos.z + fz * 3.0
      );
      dampSpeed = 8.0;
    } else if (mode === 'go_cinematic' && this.goCinematicActive) {
      // Dramatic half-crane whip-pan toward the breaching entry zone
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
      // Third-person over-the-shoulder behind Alpha Z ('scout', 'raid', 'victory', 'defeat')
      // Smoothly drops lower & tighter over Alpha Z's shoulder when crouching
      const baseDist = THREE.MathUtils.lerp(
        this.standDistance,
        this.crouchDistance,
        this.crouchBlend
      );
      const baseHeight = THREE.MathUtils.lerp(
        this.standHeight,
        this.crouchHeight,
        this.crouchBlend
      );
      const shoulder = THREE.MathUtils.lerp(
        this.standShoulder,
        this.crouchShoulder,
        this.crouchBlend
      );
      const lookY = THREE.MathUtils.lerp(1.15, 0.82, this.crouchBlend);
      const lookAhead = THREE.MathUtils.lerp(2.8, 3.1, this.crouchBlend);

      const pitchHeightOffset = this.orbitPitch * 3.2;
      const distScale = 1 - this.orbitPitch * 0.24;
      const dist = baseDist * distScale;
      const height = Math.max(2.1, baseHeight + pitchHeightOffset);

      const rx = Math.cos(this.orbitYaw);
      const rz = Math.sin(this.orbitYaw);

      this.desiredPos.set(
        playerPos.x - fx * dist + rx * shoulder,
        playerPos.y + height,
        playerPos.z - fz * dist + rz * shoulder
      );
      this.desiredLook.set(
        playerPos.x + fx * lookAhead + rx * 0.24,
        playerPos.y + lookY - this.orbitPitch * 0.75,
        playerPos.z + fz * lookAhead + rz * 0.24
      );
      dampSpeed = 9.5;
    }

    const alpha = 1 - Math.exp(-dampSpeed * step);
    this.currentPos.lerp(this.desiredPos, alpha);
    this.currentLook.lerp(this.desiredLook, alpha);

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
