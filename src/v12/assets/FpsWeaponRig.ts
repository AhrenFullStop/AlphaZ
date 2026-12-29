import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader';

export type FpWeaponId = 'none' | 'pistol' | 'rifle' | 'hatchet';

interface WeaponTransform {
  hipPos: THREE.Vector3;
  hipRot: THREE.Euler;
  adsPos: THREE.Vector3;
  adsRot: THREE.Euler;
  scale: number;
  muzzleLocal: THREE.Vector3;
}

const WEAPON_XFORM: Record<Exclude<FpWeaponId, 'none'>, WeaponTransform> = {
  pistol: {
    hipPos: new THREE.Vector3(0.24, -0.22, -0.40),
    hipRot: new THREE.Euler(0.03, Math.PI / 2 - 0.04, 0.0),
    adsPos: new THREE.Vector3(0.0, -0.108, -0.35),
    adsRot: new THREE.Euler(0.0, Math.PI / 2, 0.0),
    scale: 1.0,
    muzzleLocal: new THREE.Vector3(0.22, 0.08, 0.0),
  },
  rifle: {
    hipPos: new THREE.Vector3(0.25, -0.24, -0.50),
    hipRot: new THREE.Euler(0.02, Math.PI / 2 - 0.04, 0.0),
    adsPos: new THREE.Vector3(0.0, -0.114, -0.39),
    adsRot: new THREE.Euler(0.0, Math.PI / 2, 0.0),
    scale: 0.92,
    muzzleLocal: new THREE.Vector3(0.55, 0.08, 0.0),
  },
  hatchet: {
    hipPos: new THREE.Vector3(0.24, -0.24, -0.42),
    hipRot: new THREE.Euler(-0.35, Math.PI / 2 + 0.25, -0.2),
    adsPos: new THREE.Vector3(0.22, -0.21, -0.38),
    adsRot: new THREE.Euler(-0.2, Math.PI / 2 + 0.2, -0.1),
    scale: 0.95,
    muzzleLocal: new THREE.Vector3(0.15, 0.15, 0.0),
  },
};

export interface CasingFx {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

/**
 * Real Poly Haven GLB First-Person weapon rig with iron-sight ADS lerp,
 * recoil blowback, muzzle flash light/card, and brass casing ejection.
 */
export class FpsWeaponRig {
  public readonly group: THREE.Group;
  private readonly pistol: THREE.Group;
  private readonly rifle: THREE.Group;
  private readonly hatchet: THREE.Group;
  private readonly muzzleFlash: THREE.Mesh;
  private readonly muzzleLight: THREE.PointLight;
  private readonly casings: CasingFx[] = [];
  private readonly sceneRef: THREE.Scene;

  private activeWeapon: FpWeaponId = 'none';
  private adsBlend = 0;
  private recoilKick = 0;
  private flashTimer = 0;
  private swingTimer = 0;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;
  private casingIdx = 0;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();
  private readonly tmpWorld = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();

  constructor(assets: AssetLoader, scene: THREE.Scene) {
    this.sceneRef = scene;
    this.group = new THREE.Group();
    this.group.name = 'fps_weapon_rig';

    // Real Poly Haven GLBs
    this.pistol = assets.clonePropSync('service_pistol', { castShadow: false, receiveShadow: false });
    this.rifle = assets.clonePropSync('bolt_action_rifle_7_62', { castShadow: false, receiveShadow: false });
    this.hatchet = assets.clonePropSync('hatchet', { castShadow: false, receiveShadow: false });

    for (const w of [this.pistol, this.rifle, this.hatchet]) {
      w.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.renderOrder = 30;
          m.frustumCulled = false;
        }
      });
      w.visible = false;
      this.group.add(w);
    }

    // Additive muzzle flash star texture
    const flashCanvas = document.createElement('canvas');
    flashCanvas.width = flashCanvas.height = 64;
    const fx = flashCanvas.getContext('2d')!;
    fx.translate(32, 32);
    for (let i = 0; i < 8; i++) {
      fx.rotate(Math.PI / 4 + (i % 2) * 0.1);
      const g = fx.createLinearGradient(0, 0, 0, 30);
      g.addColorStop(0, 'rgba(255,244,210,1)');
      g.addColorStop(0.5, 'rgba(255,155,40,0.8)');
      g.addColorStop(1, 'rgba(255,70,0,0)');
      fx.fillStyle = g;
      fx.beginPath();
      fx.moveTo(-4, 0);
      fx.lineTo(0, i % 2 ? 28 : 20);
      fx.lineTo(4, 0);
      fx.fill();
    }
    const flashTex = new THREE.CanvasTexture(flashCanvas);
    flashTex.colorSpace = THREE.SRGBColorSpace;
    const flashMat = new THREE.MeshBasicMaterial({
      map: flashTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), flashMat);
    this.muzzleFlash.visible = false;
    this.muzzleFlash.renderOrder = 35;
    this.group.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0xffb55a, 0, 7, 2);
    this.group.add(this.muzzleLight);

    // Reusable brass casing pool
    const caseGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.026, 6);
    const caseMat = new THREE.MeshStandardMaterial({ color: 0xc59a4a, roughness: 0.3, metalness: 0.85 });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(caseGeo, caseMat);
      m.visible = false;
      this.sceneRef.add(m);
      this.casings.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
      });
    }

    this.setWeapon('pistol');
  }

  public get weapon(): FpWeaponId {
    return this.activeWeapon;
  }

  public setWeapon(w: FpWeaponId): void {
    this.activeWeapon = w;
    this.pistol.visible = w === 'pistol';
    this.rifle.visible = w === 'rifle';
    this.hatchet.visible = w === 'hatchet';
  }

  public getAdsBlend(): number {
    return this.adsBlend;
  }

  public triggerFire(camera: THREE.Camera, suppressed = false): void {
    if (this.activeWeapon === 'hatchet' || this.activeWeapon === 'none') {
      this.swingTimer = 0.28;
      return;
    }
    this.recoilKick = this.activeWeapon === 'rifle' ? 1.0 : 0.72;
    this.flashTimer = suppressed ? 0.025 : 0.055;
    this.muzzleFlash.visible = !suppressed;
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleLight.intensity = suppressed ? 1.2 : 6.0;

    // Position muzzle flash in front of barrel
    if (this.activeWeapon === 'pistol') {
      this.muzzleFlash.position.set(this.adsBlend > 0.5 ? 0 : 0.16, this.adsBlend > 0.5 ? -0.05 : -0.14, this.adsBlend > 0.5 ? -0.56 : -0.62);
    } else {
      this.muzzleFlash.position.set(this.adsBlend > 0.5 ? 0 : 0.18, this.adsBlend > 0.5 ? -0.06 : -0.18, this.adsBlend > 0.5 ? -0.92 : -1.0);
    }
    this.muzzleLight.position.copy(this.muzzleFlash.position);

    // Eject spinning brass casing into world space
    const c = this.casings[this.casingIdx++ % this.casings.length];
    camera.getWorldPosition(this.tmpWorld);
    camera.getWorldDirection(this.tmpFwd);
    this.tmpRight.crossVectors(this.tmpFwd, THREE.Object3D.DEFAULT_UP).normalize();
    c.mesh.visible = true;
    c.mesh.position
      .copy(this.tmpWorld)
      .addScaledVector(this.tmpFwd, 0.34)
      .addScaledVector(this.tmpRight, this.adsBlend > 0.5 ? 0.08 : 0.22)
      .add(new THREE.Vector3(0, -0.1, 0));
    c.vel
      .copy(this.tmpRight)
      .multiplyScalar(1.6 + Math.random() * 0.7)
      .addScaledVector(this.tmpFwd, -0.25)
      .add(new THREE.Vector3(0, 1.5 + Math.random() * 0.6, 0));
    c.rotVel.set(14, 9, 11);
    c.life = 1.6;
  }

  public setBiteProgress(_progress: number): void {
    // Unobstructed first-person view during committed neck-bite (no boxy primitive hands)
  }

  public update(
    dt: number,
    opts: {
      adsActive: boolean;
      moveSpeed: number;
      lookDeltaX: number;
      lookDeltaY: number;
      leanRollRad: number;
      visible: boolean;
      groundY: number;
    }
  ): void {
    this.group.visible = opts.visible;
    const targetAds = opts.adsActive && (this.activeWeapon === 'pistol' || this.activeWeapon === 'rifle') ? 1 : 0;
    this.adsBlend += (targetAds - this.adsBlend) * (1 - Math.exp(-15 * dt));

    this.recoilKick = Math.max(0, this.recoilKick - dt * 6.5);
    this.swingTimer = Math.max(0, this.swingTimer - dt);

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Sway & bob
    this.swayX += (THREE.MathUtils.clamp(-opts.lookDeltaX * 0.0025, -0.028, 0.028) - this.swayX) * (1 - Math.exp(-10 * dt));
    this.swayY += (THREE.MathUtils.clamp(-opts.lookDeltaY * 0.002, -0.02, 0.02) - this.swayY) * (1 - Math.exp(-10 * dt));
    if (opts.moveSpeed > 0.2) {
      this.bobPhase += dt * (4.5 + opts.moveSpeed * 1.4);
    }
    const bobScale = (1 - this.adsBlend * 0.85) * Math.min(1, opts.moveSpeed / 3.2);
    const bobX = Math.cos(this.bobPhase) * 0.011 * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.014 * bobScale;

    if (this.activeWeapon !== 'none') {
      const xf = WEAPON_XFORM[this.activeWeapon];
      const mesh = this.activeWeapon === 'pistol' ? this.pistol : this.activeWeapon === 'rifle' ? this.rifle : this.hatchet;
      this.tmpPos.lerpVectors(xf.hipPos, xf.adsPos, this.adsBlend);
      this.tmpPos.x += bobX + this.swayX;
      this.tmpPos.y += bobY + this.swayY + this.recoilKick * 0.016;
      this.tmpPos.z += this.recoilKick * (this.activeWeapon === 'rifle' ? 0.085 : 0.055);

      this.tmpQuat.setFromEuler(xf.hipRot);
      this.tmpQuatB.setFromEuler(xf.adsRot);
      this.tmpQuat.slerp(this.tmpQuatB, this.adsBlend);

      if (this.swingTimer > 0) {
        const s = Math.sin((1 - this.swingTimer / 0.28) * Math.PI);
        this.tmpPos.x -= s * 0.16;
        this.tmpPos.y += s * 0.08;
        this.tmpPos.z -= s * 0.14;
      }

      mesh.position.copy(this.tmpPos);
      mesh.quaternion.copy(this.tmpQuat);
      mesh.rotation.z += this.recoilKick * 0.24 - opts.leanRollRad * 0.45;
      mesh.scale.setScalar(xf.scale);
    }

    // Update brass casings
    for (const c of this.casings) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.mesh.visible = false;
        continue;
      }
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      if (c.mesh.position.y < opts.groundY + 0.015) {
        c.mesh.position.y = opts.groundY + 0.015;
        c.vel.y *= -0.35;
        c.vel.x *= 0.55;
        c.vel.z *= 0.55;
        c.rotVel.multiplyScalar(0.5);
      }
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.y += c.rotVel.y * dt;
    }
  }

  public dispose(): void {
    for (const c of this.casings) {
      this.sceneRef.remove(c.mesh);
    }
  }
}
