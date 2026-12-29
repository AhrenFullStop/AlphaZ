// Pure, unit-testable Fallout-style Alpha Reflex (slow-motion weakpoint targeting) controller.

export type WeakpointKind = 'HEAD' | 'RADIO PACK' | 'FUEL TANK' | 'KNEECAP' | 'PADLOCK';

export interface ReflexWeakpointScreen {
  id: string;
  kind: WeakpointKind;
  label: string;
  screenX: number; // 0..1
  screenY: number; // 0..1
  colorHex: string;
  targetType: 'human' | 'obstacle';
  targetId: string;
}

export interface ReflexHumanInput {
  id: string;
  alive: boolean;
  archetype: string;
  shieldBroken?: boolean;
  pos: { x: number; y: number; z: number };
  hasClearLOS: boolean;
}

export interface ReflexObstacleInput {
  id: string;
  kind: string;
  destroyed: boolean;
  cageOpened?: boolean;
  pos: { x: number; y: number; z: number };
  hasClearLOS: boolean;
}

export class AlphaReflexSystem {
  public gauge: number;
  public active = false;
  public readonly maxGauge = 100;
  public readonly timeScaleWhenActive = 0.22;
  private drainPerSec: number;
  private chargeMult = 1.0;

  constructor(opts?: { startGauge?: number; maxDurationSec?: number; chargeMult?: number }) {
    this.gauge = Math.max(0, Math.min(this.maxGauge, opts?.startGauge ?? 60));
    const duration = Math.max(1.0, opts?.maxDurationSec ?? 3.0);
    this.drainPerSec = this.maxGauge / duration;
    this.chargeMult = Math.max(0.25, opts?.chargeMult ?? 1.0);
  }

  public setChargeMult(mult: number): void {
    this.chargeMult = Math.max(0.25, mult);
  }

  public toggle(): boolean {
    if (this.active) {
      this.active = false;
      return false;
    }
    if (this.gauge >= 15) {
      this.active = true;
      return true;
    }
    return false;
  }

  public forceOff(): void {
    this.active = false;
  }

  public charge(amount: number): void {
    if (amount <= 0) return;
    this.gauge = Math.min(this.maxGauge, this.gauge + amount * this.chargeMult);
  }

  public update(realDt: number, inCombat: boolean): { worldDt: number; active: boolean; gauge: number } {
    const dt = Math.max(0, Math.min(0.1, realDt));
    if (this.active) {
      this.gauge = Math.max(0, this.gauge - this.drainPerSec * dt);
      if (this.gauge <= 0.1) {
        this.gauge = 0;
        this.active = false;
      }
    } else if (inCombat) {
      this.gauge = Math.min(this.maxGauge, this.gauge + 3.0 * this.chargeMult * dt);
    }
    const worldDt = this.active ? dt * this.timeScaleWhenActive : dt;
    return { worldDt, active: this.active, gauge: Math.round(this.gauge) };
  }

  public collectWeakpoints(
    humans: readonly ReflexHumanInput[],
    obstacles: readonly ReflexObstacleInput[],
    project: (x: number, y: number, z: number) => { x: number; y: number; inFront: boolean } | null
  ): ReflexWeakpointScreen[] {
    if (!this.active) return [];
    const out: ReflexWeakpointScreen[] = [];

    for (const h of humans) {
      if (!h.alive || !h.hasClearLOS) continue;
      if (h.archetype === 'officer') {
        const p = project(h.pos.x, h.pos.y + 1.18, h.pos.z);
        if (p && p.inFront && p.x >= 0.05 && p.x <= 0.95 && p.y >= 0.08 && p.y <= 0.92) {
          out.push({
            id: `wp_${h.id}_radio`,
            kind: 'RADIO PACK',
            label: 'RADIO PACK',
            screenX: p.x,
            screenY: p.y,
            colorHex: '#facc15',
            targetType: 'human',
            targetId: h.id,
          });
          continue;
        }
      }
      if (h.archetype === 'pyro') {
        const p = project(h.pos.x, h.pos.y + 1.25, h.pos.z);
        if (p && p.inFront && p.x >= 0.05 && p.x <= 0.95 && p.y >= 0.08 && p.y <= 0.92) {
          out.push({
            id: `wp_${h.id}_tank`,
            kind: 'FUEL TANK',
            label: 'FUEL TANK',
            screenX: p.x,
            screenY: p.y,
            colorHex: '#f97316',
            targetType: 'human',
            targetId: h.id,
          });
          continue;
        }
      }
      if (h.archetype === 'heavy' && !h.shieldBroken) {
        const p = project(h.pos.x, h.pos.y + 0.56, h.pos.z);
        if (p && p.inFront && p.x >= 0.05 && p.x <= 0.95 && p.y >= 0.08 && p.y <= 0.92) {
          out.push({
            id: `wp_${h.id}_knee`,
            kind: 'KNEECAP',
            label: 'KNEECAP',
            screenX: p.x,
            screenY: p.y,
            colorHex: '#38bdf8',
            targetType: 'human',
            targetId: h.id,
          });
          continue;
        }
      }
      if (h.archetype !== 'civilian') {
        const p = project(h.pos.x, h.pos.y + 1.62, h.pos.z);
        if (p && p.inFront && p.x >= 0.05 && p.x <= 0.95 && p.y >= 0.08 && p.y <= 0.92) {
          out.push({
            id: `wp_${h.id}_head`,
            kind: 'HEAD',
            label: 'HEAD',
            screenX: p.x,
            screenY: p.y,
            colorHex: '#ef4444',
            targetType: 'human',
            targetId: h.id,
          });
        }
      }
      if (out.length >= 6) break;
    }

    if (out.length < 7) {
      for (const o of obstacles) {
        if (o.destroyed || !o.hasClearLOS || o.kind !== 'feral_cage' || o.cageOpened) continue;
        const p = project(o.pos.x, o.pos.y + 1.15, o.pos.z);
        if (p && p.inFront && p.x >= 0.05 && p.x <= 0.95 && p.y >= 0.08 && p.y <= 0.92) {
          out.push({
            id: `wp_${o.id}_lock`,
            kind: 'PADLOCK',
            label: 'PADLOCK',
            screenX: p.x,
            screenY: p.y,
            colorHex: '#4ade80',
            targetType: 'obstacle',
            targetId: o.id,
          });
        }
      }
    }

    return out;
  }
}
