import * as THREE from 'three';

/**
 * ALPHA Z 7.0 — Production Stealth Squad Blackboard & Utility AI
 * Inspired by Splinter Cell, Metal Gear Solid V, and F.E.A.R. squad coordination:
 * - Shared Last Known Position (LKP) with 3-point expanding search sweep
 * - Coordinated Squad Roles (only 1 Alarm Runner at a time, 1 Flanker, Suppressors)
 * - Interruptible 0.85s Radio Callout wind-up before alerting nearby guards
 * - Buddy Check-Ins when a patrolling guard silently disappears
 * - Light-Sabotage Investigation when a yard lamp or generator goes dark
 */

export type GuardSquadRole = 'patrol' | 'suppressor' | 'flanker' | 'alarm_runner' | 'investigator';

export interface SearchSlot {
  pos: THREE.Vector3;
  claimedBy: string | null;
  checked: boolean;
}

export class SquadBlackboard {
  public lkpPos: THREE.Vector3 | null = null;
  public lkpAge = 999;
  public searchSlots: SearchSlot[] = [];

  public alarmRunnerId: string | null = null;
  public flankerId: string | null = null;
  public flankSide: 1 | -1 = 1;

  public darkenedLightPos: THREE.Vector3 | null = null;
  public darkenedLightClaimerId: string | null = null;

  public missingCheckPos: THREE.Vector3 | null = null;
  public missingCheckName = '';
  public missingCheckClaimerId: string | null = null;

  public reset(): void {
    this.lkpPos = null;
    this.lkpAge = 999;
    this.searchSlots = [];
    this.alarmRunnerId = null;
    this.flankerId = null;
    this.darkenedLightPos = null;
    this.darkenedLightClaimerId = null;
    this.missingCheckPos = null;
    this.missingCheckName = '';
    this.missingCheckClaimerId = null;
  }

  public tick(dt: number): void {
    this.lkpAge = Math.min(999, this.lkpAge + dt);
    if (this.lkpAge > 24) {
      this.lkpPos = null;
      this.searchSlots = [];
      this.flankerId = null;
    }
  }

  /** Record a confirmed sighting and seed a 3-point expanding flashlight sweep fan. */
  public reportContact(pos: THREE.Vector3, clampBounds: { halfW: number; halfD: number }): void {
    this.lkpPos = new THREE.Vector3(pos.x, 0, pos.z);
    this.lkpAge = 0;

    const clamp = (x: number, z: number) =>
      new THREE.Vector3(
        THREE.MathUtils.clamp(x, -clampBounds.halfW, clampBounds.halfW),
        0,
        THREE.MathUtils.clamp(z, -clampBounds.halfD, clampBounds.halfD)
      );

    // 3 expanding tactical sweep points: LKP center, East/Left flank cover, West/Right flank cover
    const angleBase = Math.atan2(pos.x, pos.z);
    this.searchSlots = [
      { pos: clamp(pos.x, pos.z), claimedBy: null, checked: false },
      {
        pos: clamp(pos.x + Math.cos(angleBase + 1.05) * 5.2, pos.z + Math.sin(angleBase + 1.05) * 5.2),
        claimedBy: null,
        checked: false,
      },
      {
        pos: clamp(pos.x + Math.cos(angleBase - 1.05) * 5.2, pos.z + Math.sin(angleBase - 1.05) * 5.2),
        claimedBy: null,
        checked: false,
      },
    ];
  }

  /** Log a lamp/generator killed by Cole or Twitch so nearest patrolling guard investigates! */
  public reportDarkenedLight(pos: THREE.Vector3): void {
    this.darkenedLightPos = new THREE.Vector3(pos.x, 0, pos.z);
    this.darkenedLightClaimerId = null;
  }

  /** Queue a buddy check-in when a patrolling guard goes silently missing. */
  public reportMissingBuddy(pos: THREE.Vector3, missingName: string): void {
    if (this.missingCheckPos) return;
    this.missingCheckPos = new THREE.Vector3(pos.x, 0, pos.z);
    this.missingCheckName = missingName;
    this.missingCheckClaimerId = null;
  }

  public releaseGuard(guardId: string): void {
    if (this.alarmRunnerId === guardId) this.alarmRunnerId = null;
    if (this.flankerId === guardId) this.flankerId = null;
    if (this.darkenedLightClaimerId === guardId) {
      this.darkenedLightClaimerId = null;
      this.darkenedLightPos = null;
    }
    if (this.missingCheckClaimerId === guardId) {
      this.missingCheckClaimerId = null;
      this.missingCheckPos = null;
    }
    for (const s of this.searchSlots) {
      if (s.claimedBy === guardId) s.claimedBy = null;
    }
  }

  /** Only ONE guard runs for the alarm post at a time (prevents clown-car alarm piling). */
  public tryClaimAlarmRunner(guardId: string): boolean {
    if (this.alarmRunnerId === null || this.alarmRunnerId === guardId) {
      this.alarmRunnerId = guardId;
      return true;
    }
    return false;
  }

  /** Assigns a single Flanker to circle ±62° around cover while squadmates suppress! */
  public tryClaimFlanker(guardId: string, activeCombatGuards: number): boolean {
    if (activeCombatGuards < 2) {
      if (this.flankerId === guardId) this.flankerId = null;
      return false;
    }
    if (this.flankerId === null) {
      this.flankerId = guardId;
      this.flankSide = Math.random() < 0.5 ? 1 : -1;
      return true;
    }
    return this.flankerId === guardId;
  }

  public computeFlankTarget(
    guardPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    clampBounds: { halfW: number; halfD: number }
  ): THREE.Vector3 {
    const dx = targetPos.x - guardPos.x;
    const dz = targetPos.z - guardPos.z;
    const len = Math.max(0.1, Math.hypot(dx, dz));
    // Perpendicular vector rotated ±65 deg to pinch the target from the side
    const px = (-dz / len) * this.flankSide;
    const pz = (dx / len) * this.flankSide;
    const fx = targetPos.x + px * 5.8 - (dx / len) * 2.2;
    const fz = targetPos.z + pz * 5.8 - (dz / len) * 2.2;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(fx, -clampBounds.halfW, clampBounds.halfW),
      0,
      THREE.MathUtils.clamp(fz, -clampBounds.halfD, clampBounds.halfD)
    );
  }

  /** Claims the next unchecked search waypoint around LKP for coordinated flashlight sweeps. */
  public claimSearchWaypoint(guardId: string): THREE.Vector3 | null {
    // Return already claimed unchecked slot first
    for (const slot of this.searchSlots) {
      if (slot.claimedBy === guardId && !slot.checked) return slot.pos;
    }
    for (const slot of this.searchSlots) {
      if (!slot.checked && slot.claimedBy === null) {
        slot.claimedBy = guardId;
        return slot.pos;
      }
    }
    return null;
  }

  public markSearchWaypointChecked(guardId: string): void {
    for (const slot of this.searchSlots) {
      if (slot.claimedBy === guardId) {
        slot.checked = true;
        slot.claimedBy = null;
      }
    }
  }
}

export const RADIO_CALLOUT_DURATION = 0.85;

export const GUARD_LIGHT_SABOTAGE_BARKS = [
  'Hey—who cut the yard lamp?!',
  'Lights just popped! Flashlight up, checking it out.',
  'Breaker tripped... stay sharp, checking the pole.',
];

export const GUARD_FLANK_BARKS = [
  'Pin it down—I am flanking left!',
  'Moving around the side! Keep it busy!',
  'Cutting off its cover—flanking now!',
];

export const GUARD_RADIO_CALLOUT_BARKS = [
  'Contact! Calling it in—',
  'Movement in the yard! Radioing—',
  'Hostile spotted! All units—',
];

export const GUARD_SEARCH_BARKS = [
  'Lost visual—sweeping the corners!',
  'Check behind the crates, it did not go far.',
  'Fanning out around last known position!',
];
