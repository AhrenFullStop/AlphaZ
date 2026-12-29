import * as THREE from 'three';
import type { BlueprintOrder, ZombieClass } from '../types';

const CLASS_HEX: Record<ZombieClass, number> = {
  normie: 0x4ade80,
  crawler: 0x38bdf8,
  skittish: 0xa78bfa,
  brute: 0xf97316,
  kamikaze: 0xef4444,
};

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  age: number;
  maxAge: number;
  gravity: number;
  drag: number;
  bounceFloor: boolean;
}

interface DebrisSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  size: THREE.Vector3;
  age: number;
  maxAge: number;
  gravity: number;
  drag: number;
  startScale: number;
  endScale: number;
  bounceFloor: boolean;
}

interface RingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  riseSpeed: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface TracerSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  baseOpacity: number;
}

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface BlueprintAnimatedMarker {
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  offset: number;
  speed: number;
  alignTangent: boolean;
}

const FLASH_POOL_SIZE = 6;
const PARTICLE_POOL_SIZE = 192;
const DEBRIS_POOL_SIZE = 96;
const FLAT_RING_POOL_SIZE = 9;
const TORUS_RING_POOL_SIZE = 9;
const TRACER_POOL_SIZE = 12;
const DECAL_POOL_SIZE = 48;

function makeGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.32, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeSplatterTexture(isScorch: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (isScorch) {
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      g.addColorStop(0, 'rgba(12,12,14,0.92)');
      g.addColorStop(0.45, 'rgba(24,20,18,0.68)');
      g.addColorStop(0.78, 'rgba(34,26,20,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    } else {
      ctx.translate(64, 64);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 40);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.65, 'rgba(220,220,220,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 40, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.21;
        const r = 20 + ((i * 19) % 34);
        const sz = 4 + (i % 5) * 2.2;
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r, sz, sz * 0.72, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Zero-allocation pooled 3D gameplay VFX manager (inspired by fable52-fps-repro & ethanplusai/zombies):
 * - Pre-allocated PointLight flash pool (NEVER adds/removes lights at runtime -> ZERO shader recompiles!)
 * - Pre-allocated GPU Points particle buffer (sparks, spores, embers, mist)
 * - Pre-allocated InstancedMesh solid debris pool (wood splinters, rubble, lure pebble)
 * - Pre-allocated Ring / Torus shockwaves, volumetric additive tracers, and ground decals
 */
export class EffectsManager {
  private readonly scene: THREE.Scene;
  private readonly fxGroup = new THREE.Group();
  private readonly blueprintGroup = new THREE.Group();

  private readonly flashPool: FlashLightSlot[] = [];
  private readonly particles: ParticleSlot[] = [];
  private readonly particlePos: Float32Array;
  private readonly particleCol: Float32Array;
  private readonly particlePoints: THREE.Points;
  private readonly particleMat: THREE.PointsMaterial;
  private readonly glowTex: THREE.CanvasTexture;
  private particleCursor = 0;
  private particlesDirty = false;

  private readonly debrisSlots: DebrisSlot[] = [];
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debrisMat: THREE.MeshStandardMaterial;
  private readonly debrisDummy = new THREE.Object3D();
  private readonly debrisColor = new THREE.Color();
  private debrisCursor = 0;
  private debrisDirty = false;

  private readonly flatRings: RingSlot[] = [];
  private readonly torusRings: RingSlot[] = [];
  private flatRingCursor = 0;
  private torusRingCursor = 0;

  private readonly tracers: TracerSlot[] = [];
  private tracerCursor = 0;

  private readonly decals: DecalSlot[] = [];
  private readonly bloodTex: THREE.CanvasTexture;
  private readonly scorchTex: THREE.CanvasTexture;
  private decalCursor = 0;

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
  private readonly tracerGeo = new THREE.BoxGeometry(0.018, 0.018, 1.0);
  private readonly decalGeo = new THREE.PlaneGeometry(1, 1);

  private readonly tmpColor = new THREE.Color();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private elapsed = 0;

  // Pre-allocated 3D Hold-to-Order Companion Arc (ZERO runtime alloc!)
  private readonly aimArcGroup = new THREE.Group();
  private readonly aimArcLine: THREE.Line;
  private readonly aimArcPos: Float32Array;
  private readonly aimArcMat: THREE.LineBasicMaterial;
  private readonly aimArcBeads: THREE.Mesh[] = [];
  private readonly aimArcBeadMat: THREE.MeshBasicMaterial;
  private readonly aimArcRing: THREE.Mesh;
  private readonly aimArcRingMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.tracerGeo.translate(0, 0, 0.5);
    this.decalGeo.rotateX(-Math.PI / 2);

    this.scene.add(this.fxGroup);
    this.scene.add(this.blueprintGroup);

    // 1. Pre-allocated PointLight flash pool (added ONCE — zero runtime shader recompiles!)
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.8);
      light.castShadow = false;
      this.fxGroup.add(light);
      this.flashPool.push({ light, age: 1, maxAge: 1, peakIntensity: 0 });
    }

    // 2. Pre-allocated GPU Points particle pool
    this.glowTex = makeGlowSpriteTexture();
    this.particlePos = new Float32Array(PARTICLE_POOL_SIZE * 3);
    this.particleCol = new Float32Array(PARTICLE_POOL_SIZE * 3);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particlePos[i * 3 + 1] = -999;
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
        age: 1,
        maxAge: 1,
        gravity: -10,
        drag: 0.96,
        bounceFloor: false,
      });
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.particleCol, 3));
    this.particleMat = new THREE.PointsMaterial({
      size: 0.42,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particlePoints = new THREE.Points(pGeo, this.particleMat);
    this.particlePoints.frustumCulled = false;
    this.fxGroup.add(this.particlePoints);

    // 3. Pre-allocated InstancedMesh solid debris pool
    this.debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.08,
    });
    this.debrisMesh = new THREE.InstancedMesh(this.boxGeo, this.debrisMat, DEBRIS_POOL_SIZE);
    this.debrisMesh.frustumCulled = false;
    this.debrisDummy.scale.set(0, 0, 0);
    this.debrisDummy.updateMatrix();
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this.debrisMesh.setMatrixAt(i, this.debrisDummy.matrix);
      this.debrisMesh.setColorAt(i, this.debrisColor.setHex(0xffffff));
      this.debrisSlots.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        size: new THREE.Vector3(0.1, 0.1, 0.1),
        age: 1,
        maxAge: 1,
        gravity: -14,
        drag: 0.97,
        startScale: 1,
        endScale: 0.25,
        bounceFloor: true,
      });
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.fxGroup.add(this.debrisMesh);

    // 4. Pre-allocated Expanding Rings (flat & torus)
    const createRingSlot = (torus: boolean): RingSlot => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(torus ? this.torusGeo : this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.fxGroup.add(mesh);
      return {
        mesh,
        mat,
        active: false,
        age: 1,
        maxAge: 1,
        startScale: 0.5,
        endScale: 2,
        baseOpacity: 0.85,
        riseSpeed: 0,
      };
    };
    for (let i = 0; i < FLAT_RING_POOL_SIZE; i++) this.flatRings.push(createRingSlot(false));
    for (let i = 0; i < TORUS_RING_POOL_SIZE; i++) this.torusRings.push(createRingSlot(true));

    // 5. Pre-allocated Volumetric Additive Bullet Tracers
    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.tracerGeo, mat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.tracers.push({ mesh, mat, age: 1, maxAge: 0.1, baseOpacity: 0.85 });
    }

    // 6. Pre-allocated Ground Decals (blood / emerald ichor / blast scorch)
    this.bloodTex = makeSplatterTexture(false);
    this.scorchTex = makeSplatterTexture(true);
    for (let i = 0; i < DECAL_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.bloodTex,
        color: 0x5c0f14,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const mesh = new THREE.Mesh(this.decalGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.fxGroup.add(mesh);
      this.decals.push({ mesh, mat });
    }

    // 7. Pre-allocated 3D Hold-to-Order Companion Arc (24 segments + 8 sliding beads + lock ring)
    this.aimArcPos = new Float32Array(25 * 3);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(this.aimArcPos, 3));
    this.aimArcMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.aimArcLine = new THREE.Line(arcGeo, this.aimArcMat);
    this.aimArcLine.frustumCulled = false;
    this.aimArcGroup.add(this.aimArcLine);

    this.aimArcBeadMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const bead = new THREE.Mesh(this.sphereGeo, this.aimArcBeadMat);
      bead.scale.setScalar(0.16);
      this.aimArcGroup.add(bead);
      this.aimArcBeads.push(bead);
    }

    this.aimArcRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aimArcRing = new THREE.Mesh(this.ringGeo, this.aimArcRingMat);
    this.aimArcRing.rotation.x = -Math.PI * 0.5;
    this.aimArcGroup.add(this.aimArcRing);
    this.aimArcGroup.visible = false;
    this.fxGroup.add(this.aimArcGroup);
  }

  /** Updates the zero-alloc 3D Hold-to-Order ballistic arc between Cole's left hand and live aimed target. */
  public setAimOrderArc(
    visible: boolean,
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    isTargetLocked: boolean,
    timeSec: number
  ): void {
    this.aimArcGroup.visible = visible;
    if (!visible) return;
    this.aimArcMat.color.setHex(colorHex);
    this.aimArcBeadMat.color.setHex(colorHex);
    this.aimArcRingMat.color.setHex(colorHex);
    this.aimArcMat.opacity = isTargetLocked ? 0.98 : 0.72;
    this.aimArcBeadMat.opacity = isTargetLocked ? 1.0 : 0.78;

    const dist = from.distanceTo(to);
    const arcLift = THREE.MathUtils.clamp(dist * 0.22, 0.65, 4.2);
    const midX = (from.x + to.x) * 0.5;
    const midY = Math.max(from.y, to.y) + arcLift;
    const midZ = (from.z + to.z) * 0.5;

    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const omt = 1 - t;
      this.aimArcPos[i * 3] = omt * omt * from.x + 2 * omt * t * midX + t * t * to.x;
      this.aimArcPos[i * 3 + 1] = omt * omt * from.y + 2 * omt * t * midY + t * t * to.y;
      this.aimArcPos[i * 3 + 2] = omt * omt * from.z + 2 * omt * t * midZ + t * t * to.z;
    }
    (this.aimArcLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < this.aimArcBeads.length; i++) {
      const t = ((i / this.aimArcBeads.length) + timeSec * 1.15) % 1;
      const omt = 1 - t;
      const b = this.aimArcBeads[i];
      b.position.set(
        omt * omt * from.x + 2 * omt * t * midX + t * t * to.x,
        omt * omt * from.y + 2 * omt * t * midY + t * t * to.y,
        omt * omt * from.z + 2 * omt * t * midZ + t * t * to.z
      );
      // Taper beads near Cole's pointing hand so perspective never balloons the closest orb!
      const nearTaper = Math.min(1, t / 0.28);
      b.scale.setScalar((isTargetLocked ? 0.16 : 0.11) * (0.35 + nearTaper * 0.65) * (0.72 + 0.38 * Math.sin(t * Math.PI)));
    }

    const pulse = (isTargetLocked ? 1.05 : 0.72) + Math.sin(timeSec * (isTargetLocked ? 10 : 5)) * 0.14;
    this.aimArcRing.position.set(to.x, Math.max(0.08, to.y + 0.08), to.z);
    this.aimArcRing.scale.setScalar(pulse);
  }

  /** Temporarily exposes one slot of each pooled FX primitive during renderer.compile() warm-up. */
  public setWarmUpVisible(on: boolean): void {
    if (this.flatRings[0]) this.flatRings[0].mesh.visible = on;
    if (this.torusRings[0]) this.torusRings[0].mesh.visible = on;
    if (this.tracers[0]) this.tracers[0].mesh.visible = on;
    if (this.decals[0]) this.decals[0].mesh.visible = on;
    this.aimArcGroup.visible = on;
    if (this.decals[1]) {
      this.decals[1].mat.map = this.scorchTex;
      this.decals[1].mesh.visible = on;
    }
    if (on) {
      this.particlePos[0] = 0;
      this.particlePos[1] = 1;
      this.particlePos[2] = 0;
      (this.particlePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      this.debrisDummy.position.set(0, 1, 0);
      this.debrisDummy.scale.setScalar(0.1);
      this.debrisDummy.updateMatrix();
      this.debrisMesh.setMatrixAt(0, this.debrisDummy.matrix);
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.particlePos[1] = -999;
      (this.particlePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      this.debrisDummy.position.set(0, -999, 0);
      this.debrisDummy.scale.set(0, 0, 0);
      this.debrisDummy.updateMatrix();
      this.debrisMesh.setMatrixAt(0, this.debrisDummy.matrix);
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private addGlowParticle(opts: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    color: number;
    maxAge: number;
    gravity?: number;
    drag?: number;
    bounceFloor?: boolean;
  }): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    this.tmpColor.setHex(opts.color);
    slot.active = true;
    slot.x = opts.pos.x;
    slot.y = opts.pos.y;
    slot.z = opts.pos.z;
    slot.vx = opts.vel.x;
    slot.vy = opts.vel.y;
    slot.vz = opts.vel.z;
    slot.r = this.tmpColor.r;
    slot.g = this.tmpColor.g;
    slot.b = this.tmpColor.b;
    slot.age = 0;
    slot.maxAge = opts.maxAge;
    slot.gravity = opts.gravity ?? -10;
    slot.drag = opts.drag ?? 0.96;
    slot.bounceFloor = opts.bounceFloor ?? false;
    this.particlesDirty = true;
  }

  private addDebrisParticle(opts: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    color: number;
    size: THREE.Vector3;
    maxAge: number;
    gravity?: number;
    drag?: number;
    startScale?: number;
    endScale?: number;
    bounceFloor?: boolean;
  }): void {
    const idx = this.debrisCursor;
    this.debrisCursor = (this.debrisCursor + 1) % DEBRIS_POOL_SIZE;
    const slot = this.debrisSlots[idx];
    slot.active = true;
    slot.pos.copy(opts.pos);
    slot.vel.copy(opts.vel);
    slot.rot.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    slot.rotVel.set(
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 9
    );
    slot.size.copy(opts.size);
    slot.age = 0;
    slot.maxAge = opts.maxAge;
    slot.gravity = opts.gravity ?? -14;
    slot.drag = opts.drag ?? 0.97;
    slot.startScale = opts.startScale ?? 1;
    slot.endScale = opts.endScale ?? 0.25;
    slot.bounceFloor = opts.bounceFloor ?? true;
    this.debrisMesh.setColorAt(idx, this.debrisColor.setHex(opts.color));
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.debrisDirty = true;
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
    const pool = opts.torus ? this.torusRings : this.flatRings;
    const slot = opts.torus
      ? pool[this.torusRingCursor++ % pool.length]
      : pool[this.flatRingCursor++ % pool.length];
    slot.active = true;
    slot.age = 0;
    slot.maxAge = opts.maxAge;
    slot.startScale = opts.startScale;
    slot.endScale = opts.endScale;
    slot.baseOpacity = opts.opacity ?? 0.9;
    slot.riseSpeed = opts.riseSpeed ?? 0;
    slot.mat.color.setHex(opts.color);
    slot.mat.opacity = slot.baseOpacity;
    slot.mesh.position.copy(opts.pos);
    slot.mesh.scale.setScalar(opts.startScale);
    slot.mesh.visible = true;
  }

  private addFlashLight(
    pos: THREE.Vector3,
    color: number,
    intensity: number,
    distance: number,
    maxAge: number
  ): void {
    // Reuse idle slot or slot closest to expiring (ZERO scene light add/remove!)
    let best = this.flashPool[0];
    let bestRem = Math.max(0, best.maxAge - best.age);
    for (let i = 1; i < this.flashPool.length; i++) {
      const slot = this.flashPool[i];
      const rem = Math.max(0, slot.maxAge - slot.age);
      if (rem < bestRem) {
        best = slot;
        bestRem = rem;
      }
    }
    best.light.position.copy(pos);
    best.light.color.setHex(color);
    best.light.distance = distance;
    best.light.intensity = intensity;
    best.peakIntensity = intensity;
    best.age = 0;
    best.maxAge = maxAge;
  }

  /** Pooled blood or emerald infection ichor decal on the ground. */
  public spawnBloodDecal(pos: THREE.Vector3, infected: boolean): void {
    const slot = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % DECAL_POOL_SIZE;
    slot.mat.map = this.bloodTex;
    slot.mat.color.setHex(infected ? 0x16a34a : 0x6b1014);
    slot.mat.opacity = infected ? 0.62 : 0.72;
    slot.mesh.position.set(pos.x, Math.max(0.03, pos.y + 0.03), pos.z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.scale.setScalar(0.9 + Math.random() * 0.65);
    slot.mesh.visible = true;
  }

  /** Pooled scorch mark decal left by C4 or propane blasts. */
  public spawnScorchDecal(pos: THREE.Vector3, size = 3.2): void {
    const slot = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % DECAL_POOL_SIZE;
    slot.mat.map = this.scorchTex;
    slot.mat.color.setHex(0x141414);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(pos.x, Math.max(0.04, pos.y + 0.04), pos.z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.scale.setScalar(size);
    slot.mesh.visible = true;
  }

  /** Crisp ground dust & wet splash burst when Alpha Z executes an MGSV Dolphin Crouch-Dive! */
  public spawnDiveDust(pos: THREE.Vector3): void {
    const dustColors = [0x94a8c0, 0xbfd4eb, 0x7a90ab];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 1.6 + Math.random() * 2.8;
      this.addGlowParticle({
        pos: this.tmpPos.set(
          pos.x + Math.cos(ang) * 0.25,
          pos.y + 0.14,
          pos.z + Math.sin(ang) * 0.25
        ),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 0.9 + Math.random() * 1.4, Math.sin(ang) * spd),
        color: dustColors[i % dustColors.length],
        maxAge: 0.38 + Math.random() * 0.2,
        gravity: -2.5,
        drag: 0.92,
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
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 5.2;
      this.addDebrisParticle({
        pos: new THREE.Vector3(
          pos.x + (Math.random() - 0.5) * 1.1,
          Math.max(0.3, pos.y + Math.random() * 1.3),
          pos.z + (Math.random() - 0.5) * 1.1
        ),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.6 + Math.random() * 4.4, Math.sin(ang) * spd),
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

  /** Fiery expanding blast sparks + debris + pooled orange PointLight flash + scorch decal. */
  public spawnExplosion(pos: THREE.Vector3): void {
    const origin = new THREE.Vector3(pos.x, Math.max(0.55, pos.y), pos.z);
    this.spawnScorchDecal(new THREE.Vector3(pos.x, 0, pos.z), 3.6);

    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 3.4;
      this.addGlowParticle({
        pos: origin,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.0 + Math.random() * 3.6, Math.sin(ang) * spd),
        color: i < 4 ? 0xfef08a : i % 2 === 0 ? 0xf97316 : 0xef4444,
        maxAge: 0.45 + Math.random() * 0.25,
        gravity: 1.4,
        drag: 0.93,
      });
    }

    for (let i = 0; i < 22; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 5.0 + Math.random() * 8.5;
      this.addDebrisParticle({
        pos: origin,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.8 + Math.random() * 6.5, Math.sin(ang) * spd),
        color: i % 3 === 0 ? 0xfef08a : 0x3b332e,
        size: new THREE.Vector3(0.11, 0.08, 0.24),
        maxAge: 0.5 + Math.random() * 0.45,
        gravity: -16,
        endScale: 0.15,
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

    this.addFlashLight(new THREE.Vector3(pos.x, 1.8, pos.z), 0xff8a30, 15.0, 22.0, 0.52);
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

  /** Zero-stall emerald (or cyan for legless Crawler) burst on bite conversion or cache loot. */
  public spawnBiteBurst(pos: THREE.Vector3, isCrawler = false): void {
    const primary = isCrawler ? 0x38bdf8 : 0x4ade80;
    const secondary = isCrawler ? 0x4ade80 : 0x22c55e;
    const origin = new THREE.Vector3(pos.x, Math.max(0.45, pos.y + 0.45), pos.z);

    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.6 + Math.random() * 3.0;
      this.addGlowParticle({
        pos: origin,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.0 + Math.random() * 3.2, Math.sin(ang) * spd),
        color: i % 2 === 0 ? primary : secondary,
        maxAge: 0.48 + Math.random() * 0.25,
        gravity: -4.5,
        drag: 0.95,
      });
    }

    this.addRing({
      pos: new THREE.Vector3(pos.x, 0.14, pos.z),
      color: primary,
      startScale: 0.25,
      endScale: 2.5,
      maxAge: 0.44,
      opacity: 0.88,
      torus: true,
    });

    this.addFlashLight(origin, primary, 4.8, 9.0, 0.32);
  }

  /** Pooled volumetric additive bullet tracer + sparks + pooled muzzle PointLight flash. */
  public spawnMuzzleFlash(from: THREE.Vector3, to: THREE.Vector3, loud: boolean): void {
    const dist = from.distanceTo(to);
    if (dist > 0.3) {
      const slot = this.tracers[this.tracerCursor];
      this.tracerCursor = (this.tracerCursor + 1) % TRACER_POOL_SIZE;
      slot.mesh.position.copy(from);
      slot.mesh.lookAt(to);
      slot.mesh.scale.set(loud ? 1.8 : 1.0, loud ? 1.8 : 1.0, dist);
      slot.mat.color.setHex(loud ? 0xfde047 : 0xbae6fd);
      slot.baseOpacity = loud ? 0.9 : 0.62;
      slot.mat.opacity = slot.baseOpacity;
      slot.age = 0;
      slot.maxAge = loud ? 0.085 : 0.065;
      slot.mesh.visible = true;
    }

    this.addGlowParticle({
      pos: from,
      vel: new THREE.Vector3(0, 0.15, 0),
      color: loud ? 0xfde047 : 0x7dd3fc,
      maxAge: loud ? 0.09 : 0.06,
      gravity: 0,
      drag: 0.95,
    });

    this.addFlashLight(
      from,
      loud ? 0xffbe55 : 0x93c5fd,
      loud ? 9.5 : 2.6,
      loud ? 14 : 5.5,
      loud ? 0.12 : 0.07
    );

    const sparkCount = loud ? 8 : 4;
    for (let i = 0; i < sparkCount; i++) {
      this.addGlowParticle({
        pos: to,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.8,
          1.2 + Math.random() * 2.8,
          (Math.random() - 0.5) * 4.8
        ),
        color: 0xfde047,
        maxAge: 0.24 + Math.random() * 0.18,
        gravity: -12,
        bounceFloor: true,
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

  /** Visible parabolic pebble toss arc from Cole's hand to the landing ripple. */
  public spawnLureThrow(from: THREE.Vector3, to: THREE.Vector3): void {
    const flightTime = 0.36;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dy = to.y + 0.08 - from.y;
    const g = -14;
    const vy = (dy - 0.5 * g * flightTime * flightTime) / flightTime;
    this.addDebrisParticle({
      pos: from,
      vel: new THREE.Vector3(dx / flightTime, vy, dz / flightTime),
      color: 0xbae6fd,
      size: new THREE.Vector3(0.14, 0.14, 0.14),
      startScale: 1.0,
      endScale: 0.7,
      maxAge: flightTime + 0.1,
      gravity: g,
      drag: 1.0,
      bounceFloor: true,
    });
    this.spawnLureRipple(to);
  }

  /** Pulsing 3D tactical command beacon where Alpha Z pings the horde to CHARGE in First-Person. */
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
      this.addGlowParticle({
        pos: new THREE.Vector3(pos.x + Math.cos(ang) * 0.4, pos.y + 0.25, pos.z + Math.sin(ang) * 0.4),
        vel: new THREE.Vector3(Math.cos(ang) * 0.6, 2.4 + Math.random() * 1.4, Math.sin(ang) * 0.6),
        color: colorHex,
        maxAge: 0.55 + Math.random() * 0.25,
        gravity: -1.5,
        drag: 0.95,
      });
    }
    this.addFlashLight(new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), colorHex, 6.5, 9, 0.42);
  }

  /**
   * Clash-of-Clans Direct-Drop Blueprint Visuals.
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

        const tangent = curve.getTangent(0.97).normalize();
        const arrow = new THREE.Mesh(this.arrowGeo, glowMat);
        arrow.position.copy(end);
        arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
        arrow.scale.set(1.0, 1.0, 0.38);
        arrow.renderOrder = 11;
        this.blueprintGroup.add(arrow);
      }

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
      this.tracerGeo,
      this.decalGeo,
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

    // 1. Pooled Flash PointLights
    for (let i = 0; i < this.flashPool.length; i++) {
      const item = this.flashPool[i];
      if (item.age >= item.maxAge) {
        if (item.light.intensity !== 0) item.light.intensity = 0;
        continue;
      }
      item.age += step;
      const t = Math.min(1, item.age / item.maxAge);
      item.light.intensity = item.peakIntensity * Math.pow(1 - t, 1.8);
    }

    // 2. Pooled GPU Points Particles
    let anyParticle = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticle = true;
      p.age += step;
      const t = p.age / p.maxAge;
      const j = i * 3;
      if (t >= 1) {
        p.active = false;
        this.particlePos[j + 1] = -999;
        continue;
      }
      const dragPow = Math.pow(p.drag, step * 60);
      p.vy += p.gravity * step;
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.vz *= dragPow;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;
      if (p.bounceFloor && p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.36;
        p.vx *= 0.62;
        p.vz *= 0.62;
      }
      const fade = 1 - t * t;
      this.particlePos[j] = p.x;
      this.particlePos[j + 1] = p.y;
      this.particlePos[j + 2] = p.z;
      this.particleCol[j] = p.r * fade;
      this.particleCol[j + 1] = p.g * fade;
      this.particleCol[j + 2] = p.b * fade;
    }
    if (anyParticle || this.particlesDirty) {
      this.particlesDirty = false;
      (this.particlePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.particlePoints.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Pooled InstancedMesh Debris
    let anyDebris = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      const d = this.debrisSlots[i];
      if (!d.active) continue;
      anyDebris = true;
      d.age += step;
      const t = d.age / d.maxAge;
      if (t >= 1) {
        d.active = false;
        this.debrisDummy.position.set(0, -999, 0);
        this.debrisDummy.scale.set(0, 0, 0);
        this.debrisDummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.debrisDummy.matrix);
        continue;
      }
      const dragPow = Math.pow(d.drag, step * 60);
      d.vel.y += d.gravity * step;
      d.vel.multiplyScalar(dragPow);
      d.pos.addScaledVector(d.vel, step);
      d.rot.x += d.rotVel.x * step;
      d.rot.y += d.rotVel.y * step;
      d.rot.z += d.rotVel.z * step;
      if (d.bounceFloor && d.pos.y < 0.06) {
        d.pos.y = 0.06;
        d.vel.y = Math.abs(d.vel.y) * 0.35;
        d.vel.x *= 0.65;
        d.vel.z *= 0.65;
      }
      const sc = THREE.MathUtils.lerp(d.startScale, d.endScale, t);
      this.debrisDummy.position.copy(d.pos);
      this.debrisDummy.rotation.copy(d.rot);
      this.debrisDummy.scale.set(d.size.x * sc, d.size.y * sc, d.size.z * sc);
      this.debrisDummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.debrisDummy.matrix);
    }
    if (anyDebris || this.debrisDirty) {
      this.debrisDirty = false;
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Pooled Rings
    const updateRingPool = (pool: RingSlot[]) => {
      for (let i = 0; i < pool.length; i++) {
        const r = pool[i];
        if (!r.active) continue;
        r.age += step;
        const t = r.age / r.maxAge;
        if (t >= 1) {
          r.active = false;
          r.mesh.visible = false;
          continue;
        }
        const eased = 1 - Math.pow(1 - t, 2.2);
        r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, eased));
        r.mesh.position.y += r.riseSpeed * step;
        r.mat.opacity = r.baseOpacity * (1 - t);
      }
    };
    updateRingPool(this.flatRings);
    updateRingPool(this.torusRings);

    // 5. Pooled Volumetric Tracers
    for (let i = 0; i < this.tracers.length; i++) {
      const tr = this.tracers[i];
      if (!tr.mesh.visible) continue;
      tr.age += step;
      const t = tr.age / tr.maxAge;
      if (t >= 1) {
        tr.mesh.visible = false;
        continue;
      }
      tr.mat.opacity = (1 - t) * tr.baseOpacity;
    }

    // 6. Blueprint markers & pulses
    for (let i = 0; i < this.blueprintMarkers.length; i++) {
      const m = this.blueprintMarkers[i];
      const u = (m.offset + this.elapsed * m.speed) % 0.94;
      m.curve.getPoint(u, this.tmpPos);
      m.mesh.position.copy(this.tmpPos);
      if (m.alignTangent) {
        m.curve.getTangent(u, this.tmpTan);
        m.mesh.lookAt(this.tmpPos.x + this.tmpTan.x, this.tmpPos.y + this.tmpTan.y, this.tmpPos.z + this.tmpTan.z);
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

    for (const slot of this.flashPool) {
      this.fxGroup.remove(slot.light);
      slot.light.dispose();
    }
    this.flashPool.length = 0;

    this.particlePoints.geometry.dispose();
    this.particleMat.dispose();
    this.glowTex.dispose();

    this.debrisMat.dispose();
    this.debrisMesh.dispose();

    for (const r of this.flatRings) r.mat.dispose();
    for (const r of this.torusRings) r.mat.dispose();
    for (const tr of this.tracers) tr.mat.dispose();
    for (const d of this.decals) d.mat.dispose();
    this.bloodTex.dispose();
    this.scorchTex.dispose();

    this.boxGeo.dispose();
    this.sphereGeo.dispose();
    this.dotGeo.dispose();
    this.dashGeo.dispose();
    this.ringGeo.dispose();
    this.torusGeo.dispose();
    this.arrowGeo.dispose();
    this.beaconGeo.dispose();
    this.tracerGeo.dispose();
    this.decalGeo.dispose();

    this.aimArcLine.geometry.dispose();
    this.aimArcMat.dispose();
    this.aimArcBeadMat.dispose();
    this.aimArcRingMat.dispose();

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
