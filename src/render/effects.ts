import * as THREE from 'three';
import type { BlueprintOrder, StagingZoneDef, ZombieClass } from '../types';

const CLASS_HEX: Record<ZombieClass, number> = {
  shambler: 0x4ade80,
  runner: 0xfacc15,
  brute: 0xf97316,
  crawler: 0x38bdf8,
  screamer: 0xc084fc,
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

interface BlueprintAnimatedBead {
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  offset: number;
  speed: number;
}

/**
 * Manages transient 3D gameplay VFX (wood shatter, explosions, Screamer sonic rings,
 * bite conversion bursts, muzzle tracers, pebble lure ripples) and animated 3D Blueprint
 * tactical order arrows matching VISUAL_BIBLE.md & 02_heist_blueprint_view.jpg.
 */
export class EffectsManager {
  private readonly scene: THREE.Scene;
  private readonly fxGroup = new THREE.Group();
  private readonly blueprintGroup = new THREE.Group();

  private readonly particles: ParticleItem[] = [];
  private readonly rings: ExpandingRingItem[] = [];
  private readonly lights: FlashLightItem[] = [];
  private readonly tracers: TracerItem[] = [];
  private readonly blueprintBeads: BlueprintAnimatedBead[] = [];
  private readonly blueprintPulses: Array<{ mesh: THREE.Mesh; baseScale: number; phase: number }> = [];

  // Shared lightweight geometries
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly sphereGeo = new THREE.SphereGeometry(0.5, 10, 8);
  private readonly ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
  private readonly torusGeo = new THREE.TorusGeometry(1.0, 0.065, 8, 36);
  private readonly coneGeo = new THREE.ConeGeometry(0.32, 0.72, 8);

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

  private addFlashLight(pos: THREE.Vector3, color: number, intensity: number, distance: number, maxAge: number): void {
    const light = new THREE.PointLight(color, intensity, distance, 1.5);
    light.position.copy(pos);
    this.fxGroup.add(light);
    this.lights.push({ light, age: 0, maxAge, peakIntensity: intensity });
  }

  /** Tumbling wood splinters & dust when a Brute smashes a weak wooden wall or crate. */
  public spawnWoodShatter(pos: THREE.Vector3): void {
    const woodColors = [0x8c6239, 0x6b4827, 0xa87c4f, 0x4e351e];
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

    // Brief warm dust impact ring
    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.12, pos.z),
      color: 0xf97316,
      startScale: 0.4,
      endScale: 2.6,
      maxAge: 0.38,
      opacity: 0.55,
    });
  }

  /** Fiery expanding blast sphere + hot flying sparks + temporary orange PointLight flash. */
  public spawnExplosion(pos: THREE.Vector3): void {
    const origin = new THREE.Vector3(pos.x, Math.max(0.55, pos.y), pos.z);

    // Core fireball puff (bright yellow-orange expanding sphere)
    this.addParticle({
      pos: origin,
      vel: new THREE.Vector3(0, 0.9, 0),
      color: 0xfef08a,
      emissive: true,
      sphere: true,
      size: new THREE.Vector3(1.1, 1.1, 1.1),
      startScale: 0.6,
      endScale: 3.4,
      maxAge: 0.34,
      gravity: 0,
      drag: 0.92,
      bounceFloor: false,
    });

    // Secondary orange flame & dark smoke billowing puffs
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.0;
      const isFlame = i < 6;
      this.addParticle({
        pos: origin.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6)
        ),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 3.4, Math.sin(ang) * spd),
        color: isFlame ? (i % 2 === 0 ? 0xf97316 : 0xef4444) : 0x1e2430,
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

    // Radial flying hot sparks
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

    // Shockwave ring
    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.16, pos.z),
      color: 0xf97316,
      startScale: 0.5,
      endScale: 6.2,
      maxAge: 0.48,
      opacity: 0.95,
      torus: true,
    });

    // Dramatic temporary orange PointLight flash
    this.addFlashLight(
      new THREE.Vector3(pos.x, 1.8, pos.z),
      0xff7b24,
      14.0,
      20.0,
      0.55
    );
  }

  /** Expanding violet torus shockwaves for the Screamer's sonic lure. */
  public spawnSonicRing(pos: THREE.Vector3): void {
    const base = new THREE.Vector3(pos.x, 0.85, pos.z);
    for (let i = 0; i < 3; i++) {
      this.addRing({
        pos: new THREE.Vector3(base.x, base.y - i * 0.22, base.z),
        color: i === 0 ? 0xe879f9 : 0xc084fc,
        startScale: 0.35 + i * 0.35,
        endScale: 8.5 - i * 1.1,
        maxAge: 0.85 + i * 0.18,
        opacity: 0.92 - i * 0.18,
        torus: true,
        riseSpeed: 0.35,
      });
    }
    this.addFlashLight(new THREE.Vector3(pos.x, 1.5, pos.z), 0xc084fc, 5.5, 11, 0.45);
  }

  /** Emerald (or cyan-emerald for legless Crawler conversion) particle pop on bite/infection. */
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
      endScale: 2.4,
      maxAge: 0.46,
      opacity: 0.9,
      torus: true,
    });

    this.addFlashLight(origin, primary, 4.5, 8.5, 0.32);
  }

  /** Bullet tracer line + impact sparks + brief muzzle PointLight (subtle if suppressed, fiery if loud). */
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

    // Muzzle flash star puff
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

    // Brief muzzle PointLight
    this.addFlashLight(
      from,
      loud ? 0xf59e0b : 0x93c5fd,
      loud ? 9.5 : 2.2,
      loud ? 13 : 5,
      loud ? 0.14 : 0.08
    );

    // Impact sparks at hit point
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
    const p = new THREE.Vector3(pos.x, 0.09, pos.z);
    this.addRing({
      pos: p,
      color: 0x7dd3fc,
      startScale: 0.15,
      endScale: 2.2,
      maxAge: 0.55,
      opacity: 0.72,
    });
    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.11, pos.z),
      color: 0xe2e8f0,
      startScale: 0.05,
      endScale: 1.35,
      maxAge: 0.42,
      opacity: 0.52,
    });
  }

  /**
   * Renders stylized 3D animated curved dotted/dashed arrows from staging zones to targets
   * in Blueprint view (matching 02_heist_blueprint_view.jpg).
   */
  public setBlueprintArrows(orders: BlueprintOrder[], stagingZones: StagingZoneDef[]): void {
    this.clearBlueprintArrows();

    const zoneMap = new Map<string, StagingZoneDef>();
    for (const z of stagingZones) {
      zoneMap.set(z.id, z);
    }

    orders.forEach((order, idx) => {
      const zone = zoneMap.get(order.stagingZoneId);
      if (!zone) return;

      const color = CLASS_HEX[order.zombieClass] ?? 0x4ade80;
      const start = new THREE.Vector3(zone.x, 0.45, zone.z);
      const end = new THREE.Vector3(order.targetPos.x, 0.45, order.targetPos.z);

      const dir = new THREE.Vector3().subVectors(end, start);
      const dist = dir.length();
      if (dist < 0.2) return;

      // Gentle lateral arc so multiple orders from the same zone don't overlap identically
      const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      const arcSign = idx % 2 === 0 ? 1 : -1;
      const arcAmt = Math.min(3.0, dist * 0.18) * arcSign * (0.65 + (idx % 3) * 0.25);
      const mid = new THREE.Vector3()
        .addVectors(start, end)
        .multiplyScalar(0.5)
        .addScaledVector(perp, arcAmt);
      mid.y = 0.72;

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);

      // Faint glowing guide ribbon line
      const pts = curve.getPoints(28);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.blueprintGroup.add(new THREE.Line(lineGeo, lineMat));

      // Animated flowing glowing dots/dashes along the curve
      const beadCount = Math.max(5, Math.min(18, Math.floor(dist * 1.15)));
      const beadMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      for (let i = 0; i < beadCount; i++) {
        const bead = new THREE.Mesh(this.sphereGeo, beadMat);
        bead.scale.set(0.24, 0.14, 0.34);
        this.blueprintGroup.add(bead);
        this.blueprintBeads.push({
          mesh: bead,
          curve,
          offset: i / beadCount,
          speed: order.goCode === 'start' ? 0.42 : 0.28,
        });
      }

      // Crisp directional arrowhead at destination
      const tangent = curve.getTangent(0.98).normalize();
      const arrowMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const arrow = new THREE.Mesh(this.coneGeo, arrowMat);
      arrow.position.copy(end);
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
      this.blueprintGroup.add(arrow);

      // Pulsing ground target reticle ring
      const reticleMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const reticle = new THREE.Mesh(this.torusGeo, reticleMat);
      reticle.rotation.x = -Math.PI / 2;
      reticle.position.set(end.x, 0.18, end.z);
      reticle.scale.setScalar(0.85);
      this.blueprintGroup.add(reticle);
      this.blueprintPulses.push({ mesh: reticle, baseScale: 0.85, phase: idx * 0.9 });

      // Screamer orders show signature concentric violet sonic lure radius rings
      if (order.zombieClass === 'screamer') {
        for (const r of [2.2, 4.2, 6.2]) {
          const sonicMat = new THREE.MeshBasicMaterial({
            color: 0xc084fc,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const sRing = new THREE.Mesh(this.torusGeo, sonicMat);
          sRing.rotation.x = -Math.PI / 2;
          sRing.position.set(end.x, 0.2, end.z);
          sRing.scale.setScalar(r);
          this.blueprintGroup.add(sRing);
          this.blueprintPulses.push({ mesh: sRing, baseScale: r, phase: r * 0.7 });
        }
      }
    });
  }

  public clearBlueprintArrows(): void {
    const sharedGeos = new Set<THREE.BufferGeometry>([
      this.boxGeo,
      this.sphereGeo,
      this.ringGeo,
      this.torusGeo,
      this.coneGeo,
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
    this.blueprintBeads.length = 0;
    this.blueprintPulses.length = 0;
  }

  public update(dt: number): void {
    const step = Math.min(dt, 0.1);
    this.elapsed += step;

    // Update particles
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

      const scaleFactor = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.mesh.scale.multiplyScalar(
        scaleFactor / Math.max(0.001, THREE.MathUtils.lerp(p.startScale, p.endScale, Math.max(0, t - step / p.maxAge)))
      );

      const mat = p.mesh.material;
      if (mat instanceof THREE.MeshBasicMaterial || mat instanceof THREE.MeshStandardMaterial) {
        mat.opacity = 1 - t * t;
      }
    }

    // Update expanding rings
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

    // Update temporary point lights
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

    // Update muzzle tracers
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

    // Animate Blueprint arrows flowing smoothly toward targets
    const tmpPos = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    for (let i = 0; i < this.blueprintBeads.length; i++) {
      const b = this.blueprintBeads[i];
      const u = (b.offset + this.elapsed * b.speed) % 1;
      b.curve.getPoint(u, tmpPos);
      b.curve.getTangent(u, tmpTan);
      b.mesh.position.copy(tmpPos);
      b.mesh.lookAt(tmpPos.x + tmpTan.x, tmpPos.y + tmpTan.y, tmpPos.z + tmpTan.z);
    }

    for (let i = 0; i < this.blueprintPulses.length; i++) {
      const p = this.blueprintPulses[i];
      const pulse = 1 + Math.sin(this.elapsed * 3.4 + p.phase) * 0.08;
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
    this.ringGeo.dispose();
    this.torusGeo.dispose();
    this.coneGeo.dispose();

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

    // Organic drifting dark charcoal-indigo cloud texture
    float n1 = fbm(vWorldXZ * 0.11 + vec2(uTime * 0.14, uTime * 0.07));
    float n2 = fbm(vWorldXZ * 0.22 - vec2(uTime * 0.09, -uTime * 0.12));
    float cloud = mix(n1, n2, 0.5);

    // Soft organic feathered reveal border
    float fogDensity = smoothstep(0.08, 0.85, rawMask + (cloud - 0.45) * 0.34);

    vec3 deepSlate = vec3(0.055, 0.086, 0.165);   // #0F172A
    vec3 mistIndigo = vec3(0.145, 0.205, 0.325);  // subtle moonlit cloud highlights
    vec3 col = mix(deepSlate, mistIndigo, cloud * 0.72);

    float alpha = fogDensity * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Rolling dark charcoal-indigo Fog-of-War grid over unscouted compound zones
 * (matches 02_heist_blueprint_view.jpg). Smoothly fades cells open as Alpha Z scouts.
 */
export class FogOfWarGrid {
  private readonly scene: THREE.Scene;
  private readonly mapWidth: number;
  private readonly mapDepth: number;
  private readonly cols: number;
  private readonly rows: number;

  /** Target fog value per cell: 1 = unscouted fog, 0 = scouted/clear */
  private readonly targetGrid: Float32Array;
  /** Current smoothly interpolated fog value per cell */
  private readonly currentGrid: Float32Array;
  private readonly texData: Uint8Array<ArrayBuffer>;
  private readonly dataTex: THREE.DataTexture;

  private readonly plane: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  private dirty = true;
  private elapsed = 0;

  constructor(scene: THREE.Scene, mapWidth: number, mapDepth: number, cellSize = 1.5) {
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
        uOpacity: { value: 0.92 },
      },
      transparent: true,
      depthWrite: false,
    });

    const geo = new THREE.PlaneGeometry(this.mapWidth + 6, this.mapDepth + 6);
    geo.rotateX(-Math.PI / 2);

    this.plane = new THREE.Mesh(geo, this.material);
    this.plane.position.y = 4.6;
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
          // Soft feathered edge near perimeter of vision radius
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
