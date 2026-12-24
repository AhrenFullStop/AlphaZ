import * as THREE from 'three';
import type { BlueprintOrder, ZombieClass } from '../types';

const CLASS_HEX: Record<ZombieClass, number> = {
  normie: 0x4ade80,
  crawler: 0x38bdf8,
  brute: 0xf97316,
};

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
  gravity: number;
  drag: number;
  startScale: number;
  endScale: number;
  bounceFloor: boolean;
}

interface ExpandingRingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  riseSpeed: number;
}

interface FlashLightItem {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface TracerItem {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  age: number;
  maxAge: number;
}

interface BlueprintAnimatedMarker {
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  offset: number;
  speed: number;
  alignTangent: boolean;
}

/**
 * Manages transient 3D gameplay VFX (wood shatter, explosions, bite bursts,
 * muzzle tracers, pebble lure ripples, MGSV dive dust) and Clash-of-Clans
 * direct-drop Blueprint map visuals (pulsing drop-point rings + curved dotted arrows).
 */
export class EffectsManager {
  private readonly scene: THREE.Scene;
  private readonly fxGroup = new THREE.Group();
  private readonly blueprintGroup = new THREE.Group();

  private readonly particles: ParticleItem[] = [];
  private readonly rings: ExpandingRingItem[] = [];
  private readonly lights: FlashLightItem[] = [];
  private readonly tracers: TracerItem[] = [];
  private readonly blueprintMarkers: BlueprintAnimatedMarker[] = [];
  private readonly blueprintPulses: Array<{ mesh: THREE.Mesh; baseScale: number; phase: number }> = [];

  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly sphereGeo = new THREE.SphereGeometry(0.5, 10, 8);
  private readonly dotGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
  private readonly dashGeo = new THREE.BoxGeometry(0.24, 0.08, 0.68);
  private readonly ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
  private readonly torusGeo = new THREE.TorusGeometry(1.0, 0.068, 8, 36);
  private readonly arrowGeo = new THREE.ConeGeometry(0.46, 1.05, 4);
  private readonly beaconGeo = new THREE.CylinderGeometry(0.22, 0.62, 2.2, 16, 1, true);

  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.fxGroup);
    this.scene.add(this.blueprintGroup);
  }

  private addParticle(opts: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    color: number;
    emissive?: boolean;
    size: THREE.Vector3;
    maxAge: number;
    gravity?: number;
    drag?: number;
    startScale?: number;
    endScale?: number;
    sphere?: boolean;
    bounceFloor?: boolean;
  }): void {
    const mat = opts.emissive
      ? new THREE.MeshBasicMaterial({
          color: opts.color,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      : new THREE.MeshStandardMaterial({
          color: opts.color,
          roughness: 0.85,
          metalness: 0.05,
          transparent: true,
          opacity: 1,
        });

    const mesh = new THREE.Mesh(opts.sphere ? this.sphereGeo : this.boxGeo, mat);
    mesh.position.copy(opts.pos);
    mesh.scale.copy(opts.size).multiplyScalar(opts.startScale ?? 1);
    mesh.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    this.fxGroup.add(mesh);

    this.particles.push({
      mesh,
      vel: opts.vel.clone(),
      rotVel: new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      ),
      age: 0,
      maxAge: opts.maxAge,
      gravity: opts.gravity ?? -14,
      drag: opts.drag ?? 0.97,
      startScale: opts.startScale ?? 1,
      endScale: opts.endScale ?? 0.25,
      bounceFloor: opts.bounceFloor ?? true,
    });
  }

  private addRing(opts: {
    pos: THREE.Vector3;
    color: number;
    startScale: number;
    endScale: number;
    maxAge: number;
    opacity?: number;
    torus?: boolean;
    riseSpeed?: number;
  }): void {
    const mat = new THREE.MeshBasicMaterial({
      color: opts.color,
      transparent: true,
      opacity: opts.opacity ?? 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(opts.torus ? this.torusGeo : this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(opts.pos);
    mesh.scale.setScalar(opts.startScale);
    this.fxGroup.add(mesh);

    this.rings.push({
      mesh,
      mat,
      age: 0,
      maxAge: opts.maxAge,
      startScale: opts.startScale,
      endScale: opts.endScale,
      baseOpacity: opts.opacity ?? 0.9,
      riseSpeed: opts.riseSpeed ?? 0,
    });
  }

  private addFlashLight(
    pos: THREE.Vector3,
    color: number,
    intensity: number,
    distance: number,
    maxAge: number
  ): void {
    const light = new THREE.PointLight(color, intensity, distance, 1.5);
    light.position.copy(pos);
    this.fxGroup.add(light);
    this.lights.push({ light, age: 0, maxAge, peakIntensity: intensity });
  }

  /** Crisp ground dust & wet splash burst when Alpha Z executes an MGSV Dolphin Crouch-Dive! */
  public spawnDiveDust(pos: THREE.Vector3): void {
    const dustColors = [0x94a8c0, 0xbfd4eb, 0x7a90ab];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 1.6 + Math.random() * 2.8;
      this.addParticle({
        pos: new THREE.Vector3(
          pos.x + Math.cos(ang) * 0.25,
          pos.y + 0.14,
          pos.z + Math.sin(ang) * 0.25
        ),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 0.9 + Math.random() * 1.4, Math.sin(ang) * spd),
        color: dustColors[i % dustColors.length],
        emissive: true,
        sphere: true,
        size: new THREE.Vector3(0.28, 0.22, 0.28),
        startScale: 0.65,
        endScale: 1.8,
        maxAge: 0.38 + Math.random() * 0.2,
        gravity: -2.5,
        drag: 0.92,
        bounceFloor: false,
      });
    }

    this.addRing({
      pos: new THREE.Vector3(pos.x, pos.y + 0.08, pos.z),
      color: 0xbae6fd,
      startScale: 0.3,
      endScale: 1.9,
      maxAge: 0.32,
      opacity: 0.58,
    });
  }

  /** Tumbling wood splinters & impact ring when a Brute smashes a weak wooden wall. */
  public spawnWoodShatter(pos: THREE.Vector3): void {
    const woodColors = [0xa87848, 0x825a32, 0xc49562, 0x624428];
    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 5.2;
      const vel = new THREE.Vector3(
        Math.cos(ang) * spd,
        2.6 + Math.random() * 4.4,
        Math.sin(ang) * spd
      );
      this.addParticle({
        pos: new THREE.Vector3(
          pos.x + (Math.random() - 0.5) * 1.1,
          Math.max(0.3, pos.y + Math.random() * 1.3),
          pos.z + (Math.random() - 0.5) * 1.1
        ),
        vel,
        color: woodColors[i % woodColors.length],
        size: new THREE.Vector3(0.08 + Math.random() * 0.14, 0.05, 0.35 + Math.random() * 0.45),
        maxAge: 0.75 + Math.random() * 0.55,
        gravity: -15,
        endScale: 0.4,
      });
    }

    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.12, pos.z),
      color: 0xf97316,
      startScale: 0.4,
      endScale: 2.8,
      maxAge: 0.4,
      opacity: 0.65,
    });
  }

  /** Fiery expanding blast sphere + sparks + temporary orange PointLight flash. */
  public spawnExplosion(pos: THREE.Vector3): void {
    const origin = new THREE.Vector3(pos.x, Math.max(0.55, pos.y), pos.z);

    this.addParticle({
      pos: origin,
      vel: new THREE.Vector3(0, 0.9, 0),
      color: 0xfef08a,
      emissive: true,
      sphere: true,
      size: new THREE.Vector3(1.15, 1.15, 1.15),
      startScale: 0.6,
      endScale: 3.6,
      maxAge: 0.34,
      gravity: 0,
      drag: 0.92,
      bounceFloor: false,
    });

    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.0;
      const isFlame = i < 6;
      this.addParticle({
        pos: origin.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6)
        ),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 3.4, Math.sin(ang) * spd),
        color: isFlame ? (i % 2 === 0 ? 0xf97316 : 0xef4444) : 0x2a3446,
        emissive: isFlame,
        sphere: true,
        size: new THREE.Vector3(0.75, 0.75, 0.75),
        startScale: 0.5,
        endScale: isFlame ? 2.2 : 2.8,
        maxAge: isFlame ? 0.52 + Math.random() * 0.25 : 0.95 + Math.random() * 0.45,
        gravity: isFlame ? 1.5 : 2.2,
        drag: 0.93,
        bounceFloor: false,
      });
    }

    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 5.0 + Math.random() * 8.5;
      this.addParticle({
        pos: origin,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.8 + Math.random() * 6.5, Math.sin(ang) * spd),
        color: i % 3 === 0 ? 0xfef08a : 0xf97316,
        emissive: true,
        size: new THREE.Vector3(0.07, 0.07, 0.24),
        maxAge: 0.45 + Math.random() * 0.45,
        gravity: -16,
        endScale: 0.1,
      });
    }

    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.16, pos.z),
      color: 0xf97316,
      startScale: 0.5,
      endScale: 6.4,
      maxAge: 0.48,
      opacity: 0.95,
      torus: true,
    });

    this.addFlashLight(new THREE.Vector3(pos.x, 1.8, pos.z), 0xff8a30, 15.0, 22.0, 0.55);
  }

  /** Expanding shockwave ring for alarm/loud pulses. */
  public spawnSonicRing(pos: THREE.Vector3): void {
    const base = new THREE.Vector3(pos.x, 0.8, pos.z);
    for (let i = 0; i < 3; i++) {
      this.addRing({
        pos: new THREE.Vector3(base.x, base.y - i * 0.2, base.z),
        color: i === 0 ? 0xf87171 : 0xef4444,
        startScale: 0.35 + i * 0.35,
        endScale: 7.8 - i * 1.0,
        maxAge: 0.8 + i * 0.16,
        opacity: 0.86 - i * 0.18,
        torus: true,
        riseSpeed: 0.3,
      });
    }
    this.addFlashLight(new THREE.Vector3(pos.x, 1.5, pos.z), 0xef4444, 5.0, 10, 0.42);
  }

  /** Emerald (or cyan-emerald for legless Crawler) particle pop on bite conversion or cache loot. */
  public spawnBiteBurst(pos: THREE.Vector3, isCrawler = false): void {
    const primary = isCrawler ? 0x38bdf8 : 0x4ade80;
    const secondary = isCrawler ? 0x4ade80 : 0x22c55e;
    const origin = new THREE.Vector3(pos.x, Math.max(0.45, pos.y + 0.45), pos.z);

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.6 + Math.random() * 3.0;
      this.addParticle({
        pos: origin,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 3.2, Math.sin(ang) * spd),
        color: i % 2 === 0 ? primary : secondary,
        emissive: true,
        sphere: true,
        size: new THREE.Vector3(0.14, 0.14, 0.14),
        startScale: 1.0,
        endScale: 0.1,
        maxAge: 0.55 + Math.random() * 0.3,
        gravity: -4.5,
        drag: 0.95,
        bounceFloor: false,
      });
    }

    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.14, pos.z),
      color: primary,
      startScale: 0.25,
      endScale: 2.5,
      maxAge: 0.46,
      opacity: 0.9,
      torus: true,
    });

    this.addFlashLight(origin, primary, 4.8, 9.0, 0.34);
  }

  /** Bullet tracer line + impact sparks + brief muzzle PointLight. */
  public spawnMuzzleFlash(from: THREE.Vector3, to: THREE.Vector3, loud: boolean): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({
      color: loud ? 0xfde047 : 0xbae6fd,
      transparent: true,
      opacity: loud ? 0.95 : 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    this.fxGroup.add(line);
    this.tracers.push({ line, mat, age: 0, maxAge: loud ? 0.14 : 0.09 });

    this.addParticle({
      pos: from,
      vel: new THREE.Vector3(0, 0.2, 0),
      color: loud ? 0xfde047 : 0x7dd3fc,
      emissive: true,
      sphere: true,
      size: new THREE.Vector3(loud ? 0.45 : 0.18, loud ? 0.45 : 0.18, loud ? 0.45 : 0.18),
      startScale: 1.0,
      endScale: 0.15,
      maxAge: loud ? 0.11 : 0.07,
      gravity: 0,
      bounceFloor: false,
    });

    this.addFlashLight(
      from,
      loud ? 0xffbe55 : 0x93c5fd,
      loud ? 10.0 : 2.4,
      loud ? 14 : 5.5,
      loud ? 0.14 : 0.08
    );

    const sparkCount = loud ? 7 : 3;
    for (let i = 0; i < sparkCount; i++) {
      this.addParticle({
        pos: to,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          1.2 + Math.random() * 2.8,
          (Math.random() - 0.5) * 4.5
        ),
        color: 0xfde047,
        emissive: true,
        size: new THREE.Vector3(0.06, 0.06, 0.14),
        maxAge: 0.26 + Math.random() * 0.18,
        gravity: -12,
      });
    }
  }

  /** Subtle concentric ground ripple rings when Alpha Z tosses a distraction pebble. */
  public spawnLureRipple(pos: THREE.Vector3): void {
    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.09, pos.z),
      color: 0x7dd3fc,
      startScale: 0.15,
      endScale: 2.3,
      maxAge: 0.55,
      opacity: 0.78,
    });
    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.11, pos.z),
      color: 0xe2e8f0,
      startScale: 0.05,
      endScale: 1.4,
      maxAge: 0.42,
      opacity: 0.58,
    });
  }

  /** Visible parabolic pebble toss arc from Cole's hand to the landing ripple */
  public spawnLureThrow(from: THREE.Vector3, to: THREE.Vector3): void {
    const flightTime = 0.36;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dy = (to.y + 0.08) - from.y;
    const g = -14;
    const vy = (dy - 0.5 * g * flightTime * flightTime) / flightTime;
    this.addParticle({
      pos: from.clone(),
      vel: new THREE.Vector3(dx / flightTime, vy, dz / flightTime),
      color: 0xbae6fd,
      emissive: true,
      sphere: true,
      size: new THREE.Vector3(0.14, 0.14, 0.14),
      startScale: 1.0,
      endScale: 0.7,
      maxAge: flightTime + 0.08,
      gravity: g,
      drag: 1.0,
      bounceFloor: true,
    });
    this.spawnLureRipple(to);
  }

  /** Pulsing 3D tactical command beacon where Alpha Z pings the horde to CHARGE in First-Person */
  public spawnCommandBeacon(pos: THREE.Vector3, colorHex = 0x34d399): void {
    this.addRing({
      pos: new THREE.Vector3(pos.x, pos.y + 0.12, pos.z),
      color: colorHex,
      startScale: 0.35,
      endScale: 3.2,
      maxAge: 0.72,
      opacity: 0.9,
      torus: true,
    });
    this.addRing({
      pos: new THREE.Vector3(pos.x, pos.y + 0.16, pos.z),
      color: colorHex,
      startScale: 0.25,
      endScale: 1.8,
      maxAge: 0.95,
      opacity: 0.75,
      riseSpeed: 2.2,
      torus: true,
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      this.addParticle({
        pos: new THREE.Vector3(pos.x + Math.cos(ang) * 0.4, pos.y + 0.25, pos.z + Math.sin(ang) * 0.4),
        vel: new THREE.Vector3(Math.cos(ang) * 0.6, 2.4 + Math.random() * 1.4, Math.sin(ang) * 0.6),
        color: colorHex,
        emissive: true,
        sphere: true,
        size: new THREE.Vector3(0.11, 0.11, 0.11),
        startScale: 1.0,
        endScale: 0.15,
        maxAge: 0.55 + Math.random() * 0.25,
        gravity: -1.5,
        drag: 0.95,
        bounceFloor: false,
      });
    }
    this.addFlashLight(new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), colorHex, 6.5, 9, 0.45);
  }

  /**
   * Clash-of-Clans Direct-Drop Blueprint Visuals:
   * Uses `order.dropPos` directly (no staging zones!) to draw:
   * 1) Glowing pulsing Drop-Point Ring + translucent drop beacon at `order.dropPos`
   * 2) Curved glowing dotted (`normie`/`crawler`) or dashed (`brute`) trajectory from `dropPos` -> `targetPos`
   * 3) Sharp glowing arrowhead & pulsing target reticle at `order.targetPos`
   */
  public setBlueprintArrows(orders: BlueprintOrder[]): void {
    this.clearBlueprintArrows();

    orders.forEach((order, idx) => {
      const color = CLASS_HEX[order.zombieClass] ?? 0x4ade80;

      const glowMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const haloMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      // 1) Pulsing Drop-Point Ring + subtle glowing drop beacon pillar at order.dropPos
      const dropRing = new THREE.Mesh(this.torusGeo, glowMat);
      dropRing.rotation.x = -Math.PI / 2;
      dropRing.position.set(order.dropPos.x, 0.24, order.dropPos.z);
      dropRing.scale.setScalar(1.05);
      dropRing.renderOrder = 10;
      this.blueprintGroup.add(dropRing);
      this.blueprintPulses.push({ mesh: dropRing, baseScale: 1.05, phase: idx * 0.7 });

      const dropBeacon = new THREE.Mesh(this.beaconGeo, haloMat);
      dropBeacon.position.set(order.dropPos.x, 1.15, order.dropPos.z);
      dropBeacon.renderOrder = 9;
      this.blueprintGroup.add(dropBeacon);

      // 2) Curved glowing dotted/dashed trajectory arrow from dropPos -> targetPos
      const start = new THREE.Vector3(order.dropPos.x, 1.35, order.dropPos.z);
      const end = new THREE.Vector3(order.targetPos.x, 1.35, order.targetPos.z);
      const dir = new THREE.Vector3().subVectors(end, start);
      const dist = dir.length();

      if (dist >= 0.45) {
        const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
        const arcSign = idx % 2 === 0 ? 1 : -1;
        const arcAmt = Math.min(4.5, Math.max(1.2, dist * 0.22)) * arcSign * (0.72 + (idx % 3) * 0.18);
        const mid = new THREE.Vector3()
          .addVectors(start, end)
          .multiplyScalar(0.5)
          .addScaledVector(perp, arcAmt);
        mid.y = 1.75;

        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);

        const isDashed = order.zombieClass === 'brute';
        const markerGeo = isDashed ? this.dashGeo : this.dotGeo;
        const markerCount = Math.max(6, Math.min(20, Math.floor(dist * (isDashed ? 0.85 : 1.15))));

        for (let i = 0; i < markerCount; i++) {
          const marker = new THREE.Mesh(markerGeo, glowMat);
          marker.renderOrder = 10;
          this.blueprintGroup.add(marker);
          this.blueprintMarkers.push({
            mesh: marker,
            curve,
            offset: i / markerCount,
            speed: order.goCode === 'start' ? 0.38 : 0.26,
            alignTangent: isDashed,
          });
        }

        // Sharp glowing arrowhead at destination
        const tangent = curve.getTangent(0.97).normalize();
        const arrow = new THREE.Mesh(this.arrowGeo, glowMat);
        arrow.position.copy(end);
        arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
        arrow.scale.set(1.0, 1.0, 0.38);
        arrow.renderOrder = 11;
        this.blueprintGroup.add(arrow);
      }

      // 3) Pulsing Target Reticle Ring at order.targetPos
      const reticle = new THREE.Mesh(this.torusGeo, glowMat);
      reticle.rotation.x = -Math.PI / 2;
      reticle.position.set(end.x, 0.22, end.z);
      reticle.scale.setScalar(0.92);
      reticle.renderOrder = 10;
      this.blueprintGroup.add(reticle);
      this.blueprintPulses.push({ mesh: reticle, baseScale: 0.92, phase: idx * 0.85 + 1.1 });

      const outerHalo = new THREE.Mesh(this.ringGeo, haloMat);
      outerHalo.rotation.x = -Math.PI / 2;
      outerHalo.position.set(end.x, 0.18, end.z);
      outerHalo.scale.setScalar(1.38);
      outerHalo.renderOrder = 9;
      this.blueprintGroup.add(outerHalo);
      this.blueprintPulses.push({ mesh: outerHalo, baseScale: 1.38, phase: idx * 0.85 + 1.9 });
    });
  }

  public clearBlueprintArrows(): void {
    const sharedGeos = new Set<THREE.BufferGeometry>([
      this.boxGeo,
      this.sphereGeo,
      this.dotGeo,
      this.dashGeo,
      this.ringGeo,
      this.torusGeo,
      this.arrowGeo,
      this.beaconGeo,
    ]);
    const disposedMats = new Set<THREE.Material>();

    while (this.blueprintGroup.children.length > 0) {
      const child = this.blueprintGroup.children[0];
      this.blueprintGroup.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        if (!sharedGeos.has(child.geometry)) {
          child.geometry.dispose();
        }
        const m = child.material;
        if (m instanceof THREE.Material && !disposedMats.has(m)) {
          m.dispose();
          disposedMats.add(m);
        }
      }
    }
    this.blueprintMarkers.length = 0;
    this.blueprintPulses.length = 0;
  }

  public update(dt: number): void {
    const step = Math.min(dt, 0.1);
    this.elapsed += step;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += step;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        this.fxGroup.remove(p.mesh);
        if (p.mesh.material instanceof THREE.Material) p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y += p.gravity * step;
      p.vel.multiplyScalar(Math.pow(p.drag, step * 60));
      p.mesh.position.addScaledVector(p.vel, step);
      p.mesh.rotation.x += p.rotVel.x * step;
      p.mesh.rotation.y += p.rotVel.y * step;
      p.mesh.rotation.z += p.rotVel.z * step;

      if (p.bounceFloor && p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vel.y = Math.abs(p.vel.y) * 0.35;
        p.vel.x *= 0.65;
        p.vel.z *= 0.65;
      }

      const prevT = Math.max(0, t - step / p.maxAge);
      const scaleFactor = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      const prevScale = Math.max(0.001, THREE.MathUtils.lerp(p.startScale, p.endScale, prevT));
      p.mesh.scale.multiplyScalar(scaleFactor / prevScale);

      const mat = p.mesh.material;
      if (mat instanceof THREE.MeshBasicMaterial || mat instanceof THREE.MeshStandardMaterial) {
        mat.opacity = 1 - t * t;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += step;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        this.fxGroup.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const eased = 1 - Math.pow(1 - t, 2.2);
      const sc = THREE.MathUtils.lerp(r.startScale, r.endScale, eased);
      r.mesh.scale.setScalar(sc);
      r.mesh.position.y += r.riseSpeed * step;
      r.mat.opacity = r.baseOpacity * (1 - t);
    }

    for (let i = this.lights.length - 1; i >= 0; i--) {
      const item = this.lights[i];
      item.age += step;
      const t = item.age / item.maxAge;
      if (t >= 1) {
        this.fxGroup.remove(item.light);
        item.light.dispose();
        this.lights.splice(i, 1);
        continue;
      }
      item.light.intensity = item.peakIntensity * Math.pow(1 - t, 2);
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += step;
      const t = tr.age / tr.maxAge;
      if (t >= 1) {
        this.fxGroup.remove(tr.line);
        tr.line.geometry.dispose();
        tr.mat.dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      tr.mat.opacity = (1 - t) * 0.9;
    }

    const tmpPos = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    for (let i = 0; i < this.blueprintMarkers.length; i++) {
      const m = this.blueprintMarkers[i];
      const u = (m.offset + this.elapsed * m.speed) % 0.94;
      m.curve.getPoint(u, tmpPos);
      m.mesh.position.copy(tmpPos);
      if (m.alignTangent) {
        m.curve.getTangent(u, tmpTan);
        m.mesh.lookAt(tmpPos.x + tmpTan.x, tmpPos.y + tmpTan.y, tmpPos.z + tmpTan.z);
      }
    }

    for (let i = 0; i < this.blueprintPulses.length; i++) {
      const p = this.blueprintPulses[i];
      const pulse = 1 + Math.sin(this.elapsed * 3.4 + p.phase) * 0.09;
      p.mesh.scale.setScalar(p.baseScale * pulse);
    }
  }

  public dispose(): void {
    this.clearBlueprintArrows();

    for (const p of this.particles) {
      this.fxGroup.remove(p.mesh);
      if (p.mesh.material instanceof THREE.Material) p.mesh.material.dispose();
    }
    this.particles.length = 0;

    for (const r of this.rings) {
      this.fxGroup.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings.length = 0;

    for (const l of this.lights) {
      this.fxGroup.remove(l.light);
      l.light.dispose();
    }
    this.lights.length = 0;

    for (const tr of this.tracers) {
      this.fxGroup.remove(tr.line);
      tr.line.geometry.dispose();
      tr.mat.dispose();
    }
    this.tracers.length = 0;

    this.boxGeo.dispose();
    this.sphereGeo.dispose();
    this.dotGeo.dispose();
    this.dashGeo.dispose();
    this.ringGeo.dispose();
    this.torusGeo.dispose();
    this.arrowGeo.dispose();
    this.beaconGeo.dispose();

    this.scene.remove(this.fxGroup);
    this.scene.remove(this.blueprintGroup);
  }
}

const FOG_VERTEX_SHADER = /* glsl */ `
  varying vec2 vWorldXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FOG_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vWorldXZ;

  uniform sampler2D uFogTex;
  uniform vec2 uMapSize;
  uniform float uTime;
  uniform float uOpacity;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = (vWorldXZ + uMapSize * 0.5) / uMapSize;
    float rawMask = texture2D(uFogTex, clamp(uv, 0.0, 1.0)).r;

    float n1 = fbm(vWorldXZ * 0.095 + vec2(uTime * 0.14, uTime * 0.06));
    float n2 = fbm(vWorldXZ * 0.19 - vec2(uTime * 0.08, -uTime * 0.11));
    float cloud = mix(n1, n2, 0.5);

    float fogDensity = smoothstep(0.10, 0.88, rawMask + (cloud - 0.45) * 0.34);

    // Soft atmospheric twilight-blue mist (NEVER a pitch-black void!)
    vec3 twilightBase = vec3(0.125, 0.195, 0.315);
    vec3 mistGlow = vec3(0.245, 0.355, 0.525);
    vec3 col = mix(twilightBase, mistGlow, cloud * 0.78);

    float alpha = fogDensity * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Soft atmospheric twilight-mist Fog-of-War grid (default opacity ~0.68)
 * so unscouted outpost sectors feel moody & stylish without turning into a black void.
 */
export class FogOfWarGrid {
  private readonly scene: THREE.Scene;
  private readonly mapWidth: number;
  private readonly mapDepth: number;
  private readonly cols: number;
  private readonly rows: number;

  private readonly targetGrid: Float32Array;
  private readonly currentGrid: Float32Array;
  private readonly texData: Uint8Array<ArrayBuffer>;
  private readonly dataTex: THREE.DataTexture;

  private readonly plane: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  private dirty = true;
  private elapsed = 0;

  constructor(scene: THREE.Scene, mapWidth: number, mapDepth: number, cellSize = 1.6) {
    this.scene = scene;
    this.mapWidth = Math.max(4, mapWidth);
    this.mapDepth = Math.max(4, mapDepth);
    this.cols = Math.max(8, Math.ceil(this.mapWidth / cellSize));
    this.rows = Math.max(8, Math.ceil(this.mapDepth / cellSize));

    const total = this.cols * this.rows;
    this.targetGrid = new Float32Array(total).fill(1);
    this.currentGrid = new Float32Array(total).fill(1);
    this.texData = new Uint8Array(new ArrayBuffer(total)).fill(255);

    this.dataTex = new THREE.DataTexture(
      this.texData,
      this.cols,
      this.rows,
      THREE.RedFormat,
      THREE.UnsignedByteType
    );
    this.dataTex.magFilter = THREE.LinearFilter;
    this.dataTex.minFilter = THREE.LinearFilter;
    this.dataTex.wrapS = THREE.ClampToEdgeWrapping;
    this.dataTex.wrapT = THREE.ClampToEdgeWrapping;
    this.dataTex.flipY = false;
    this.dataTex.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      vertexShader: FOG_VERTEX_SHADER,
      fragmentShader: FOG_FRAGMENT_SHADER,
      uniforms: {
        uFogTex: { value: this.dataTex },
        uMapSize: { value: new THREE.Vector2(this.mapWidth, this.mapDepth) },
        uTime: { value: 0 },
        uOpacity: { value: 0.68 },
      },
      transparent: true,
      depthWrite: false,
    });

    const geo = new THREE.PlaneGeometry(this.mapWidth + 8, this.mapDepth + 8);
    geo.rotateX(-Math.PI / 2);

    this.plane = new THREE.Mesh(geo, this.material);
    this.plane.position.y = 5.6;
    this.plane.renderOrder = 8;
    this.plane.visible = false;
    this.scene.add(this.plane);
  }

  public revealCircle(worldX: number, worldZ: number, radius: number): void {
    const cellW = this.mapWidth / this.cols;
    const cellD = this.mapDepth / this.rows;
    const rSq = radius * radius;
    const minCol = Math.max(0, Math.floor((worldX - radius + this.mapWidth * 0.5) / cellW));
    const maxCol = Math.min(this.cols - 1, Math.ceil((worldX + radius + this.mapWidth * 0.5) / cellW));
    const minRow = Math.max(0, Math.floor((worldZ - radius + this.mapDepth * 0.5) / cellD));
    const maxRow = Math.min(this.rows - 1, Math.ceil((worldZ + radius + this.mapDepth * 0.5) / cellD));

    for (let r = minRow; r <= maxRow; r++) {
      const cz = -this.mapDepth * 0.5 + (r + 0.5) * cellD;
      const dz = cz - worldZ;
      for (let c = minCol; c <= maxCol; c++) {
        const cx = -this.mapWidth * 0.5 + (c + 0.5) * cellW;
        const dx = cx - worldX;
        const dSq = dx * dx + dz * dz;
        if (dSq <= rSq) {
          const idx = r * this.cols + c;
          const norm = Math.sqrt(dSq) / Math.max(0.01, radius);
          const targetVal = norm < 0.72 ? 0 : (norm - 0.72) / 0.28;
          if (targetVal < this.targetGrid[idx]) {
            this.targetGrid[idx] = targetVal;
            this.dirty = true;
          }
        }
      }
    }
  }

  public reveal(worldX: number, worldZ: number, radius = 9): void {
    this.revealCircle(worldX, worldZ, radius);
  }

  public revealAll(): void {
    this.targetGrid.fill(0);
    this.dirty = true;
  }

  public isScouted(worldX: number, worldZ: number): boolean {
    const c = Math.floor(((worldX + this.mapWidth * 0.5) / this.mapWidth) * this.cols);
    const r = Math.floor(((worldZ + this.mapDepth * 0.5) / this.mapDepth) * this.rows);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
    return this.targetGrid[r * this.cols + c] < 0.45;
  }

  public getScoutedPercent(): number {
    let revealed = 0;
    const total = this.targetGrid.length;
    for (let i = 0; i < total; i++) {
      if (this.targetGrid[i] < 0.5) revealed++;
    }
    return Math.round((revealed / Math.max(1, total)) * 100);
  }

  public setVisible(visible: boolean): void {
    this.plane.visible = visible;
  }

  public setOpacity(opacity: number): void {
    this.material.uniforms.uOpacity.value = THREE.MathUtils.clamp(opacity, 0, 1);
  }

  public update(dt: number): void {
    const step = Math.min(dt, 0.1);
    this.elapsed += step;
    this.material.uniforms.uTime.value = this.elapsed;

    if (!this.dirty) return;

    let anyChanging = false;
    const rate = Math.min(1, step * 5.2);
    for (let i = 0; i < this.currentGrid.length; i++) {
      const diff = this.targetGrid[i] - this.currentGrid[i];
      if (Math.abs(diff) > 0.004) {
        this.currentGrid[i] += diff * rate;
        anyChanging = true;
      } else {
        this.currentGrid[i] = this.targetGrid[i];
      }
      this.texData[i] = Math.round(THREE.MathUtils.clamp(this.currentGrid[i], 0, 1) * 255);
    }

    this.dataTex.needsUpdate = true;
    this.dirty = anyChanging;
  }

  public dispose(): void {
    this.scene.remove(this.plane);
    this.plane.geometry.dispose();
    this.material.dispose();
    this.dataTex.dispose();
  }
}
