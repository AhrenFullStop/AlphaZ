import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { WeaponId } from '../types';

function makeCanvasFlashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    g.addColorStop(0, 'rgba(255, 252, 226, 1)');
    g.addColorStop(0.24, 'rgba(255, 206, 102, 0.94)');
    g.addColorStop(0.56, 'rgba(255, 118, 28, 0.36)');
    g.addColorStop(1, 'rgba(255, 80, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeReflexReticleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(48, 48, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#6ee7b7';
    ctx.beginPath();
    ctx.arc(48, 48, 4.5, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.translate(48, 48);
      ctx.rotate(k * Math.PI * 0.5);
      ctx.fillRect(-1.8, 24, 3.6, 11);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeBrushedMetalTexture(baseHex: string, serrations = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 128; y += 2) {
      const v = (y * 17) % 19;
      ctx.fillStyle = v > 10 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.075)';
      ctx.fillRect(0, y, 256, 1);
    }
    const bevel = ctx.createLinearGradient(0, 0, 0, 26);
    bevel.addColorStop(0, 'rgba(220,236,252,0.28)');
    bevel.addColorStop(1, 'rgba(220,236,252,0)');
    ctx.fillStyle = bevel;
    ctx.fillRect(0, 0, 256, 26);

    if (serrations) {
      for (let x = 18; x < 76; x += 9) {
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.fillRect(x, 22, 4, 84);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(x + 4, 22, 1.5, 84);
      }
      for (let x = 178; x < 224; x += 9) {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(x, 26, 3.5, 76);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeFabricTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#364734';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(0, y, 128, 2);
    }
    for (let x = 0; x < 128; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, 0, 2, 128);
    }
    for (let i = 0; i < 14; i++) {
      const rx = ((i * 53) % 112) + 8;
      const ry = ((i * 37) % 112) + 8;
      ctx.fillStyle = 'rgba(12, 18, 14, 0.22)';
      ctx.beginPath();
      ctx.arc(rx, ry, 8 + (i % 5) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeInfectedSkinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#738b72';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 18; i++) {
      const rx = (i * 41) % 128;
      const ry = (i * 29) % 128;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(34, 52, 38, 0.24)' : 'rgba(154, 186, 148, 0.18)';
      ctx.beginPath();
      ctx.arc(rx, ry, 7 + (i % 4) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.62)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(26, 128);
    ctx.quadraticCurveTo(38, 82, 54, 48);
    ctx.quadraticCurveTo(64, 24, 58, 0);
    ctx.moveTo(54, 48);
    ctx.quadraticCurveTo(78, 36, 94, 12);
    ctx.moveTo(86, 128);
    ctx.quadraticCurveTo(80, 86, 68, 56);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeWalnutTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6c4428';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(36, 18, 8, 0.34)' : 'rgba(170, 114, 68, 0.16)';
      ctx.fillRect(0, y, 128, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface ShellSlot {
  mesh: THREE.Mesh;
  active: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
}

const BRASS_POOL_COUNT = 6;
const HULL_POOL_COUNT = 4;

/**
 * Dedicated First-Person Viewmodel renderer (rendered into a cleared depth buffer pass
 * so hands/weapons NEVER clip world walls):
 * - Zero runtime mesh/material/shell allocations (pre-allocated brass & hull shell pools)
 * - fable52-fps-repro inspired RoundedBoxGeometry sculpting, 3-plane additive muzzle flashes,
 *   diegetic canvas ammo counters, open-frame RMR reflex reticle sprite, and left-wrist EKG vitals readout.
 * - Supports immediate weapon equip (`setWeapon(w, true)`) + shader `warmUp(renderer)`.
 */
export class FpsViewmodel {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly root = new THREE.Group();
  private readonly flashLight: THREE.PointLight;
  private readonly ownedTextures: THREE.CanvasTexture[] = [];

  private readonly handsRig = new THREE.Group();
  private readonly leftArmGroup = new THREE.Group();
  private readonly rightArmGroup = new THREE.Group();

  // Diegetic wrist-watch canvas readout (updated only when state changes)
  private readonly watchCanvas: HTMLCanvasElement;
  private readonly watchCtx: CanvasRenderingContext2D | null;
  private readonly watchTex: THREE.CanvasTexture;
  private readonly watchFaceMat: THREE.MeshBasicMaterial;
  private readonly watchRingMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  private lastWatchKey = '';

  // Diegetic ammo canvas readout shared across pistol & shotgun
  private readonly ammoCanvas: HTMLCanvasElement;
  private readonly ammoCtx: CanvasRenderingContext2D | null;
  private readonly ammoTex: THREE.CanvasTexture;
  private lastAmmoKey = '';

  private readonly pistolRig = new THREE.Group();
  private readonly pistolSlide = new THREE.Group();
  private readonly pistolLaser: THREE.Mesh;
  private readonly pistolFlashGroup = new THREE.Group();
  private readonly pistolFlashMats: THREE.MeshBasicMaterial[] = [];

  private readonly shotgunRig = new THREE.Group();
  private readonly shotgunPump = new THREE.Group();
  private readonly shotgunFlashGroup = new THREE.Group();
  private readonly shotgunFlashMats: THREE.MeshBasicMaterial[] = [];

  private readonly syringeRig = new THREE.Group();
  private readonly crossbowRig = new THREE.Group();
  private readonly flareRig = new THREE.Group();

  private readonly c4Clacker = new THREE.Group();
  private readonly binocularsRig = new THREE.Group();
  private readonly orderArmGroup = new THREE.Group();
  private readonly slashSmears: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  // Zero-alloc pre-allocated shell pools
  private readonly brassShells: ShellSlot[] = [];
  private readonly hullShells: ShellSlot[] = [];
  private brassCursor = 0;
  private hullCursor = 0;
  private readonly shellGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.022, 8);
  private readonly brassMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.24,
    metalness: 0.9,
  });
  private readonly hullMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.48,
    metalness: 0.14,
  });

  private targetWeapon: WeaponId = 'none';
  private activeWeapon: WeaponId = 'none';
  private swapPhase = 0;

  private visible = true;
  private breathPhase = 0;
  private bobPhase = 0;
  private bobAmp = 0;
  private aimBlend = 0;
  private crouchBlend = 0;
  private sprintBlend = 0;
  private lensActive = false;
  private lensBlend = 0;
  private companionOrderSlot: 'A' | 'B' | null = null;
  private orderArmBlend = 0;
  private orderSnapTimer = 0;

  private swayX = 0;
  private swayY = 0;
  private biteTimer = 0;
  private biteDuration = 0.28;
  private fireTimer = 0;
  private pumpTimer = 0;
  private lureTimer = 0;
  private clackerTimer = 0;
  private flashTimer = 0;
  private scanning = false;

  // Diegetic wrist-watch stealth telemetry
  private stealthSuspicion = 0;
  private stealthInShadow = true;
  private stealthAlerted = false;

  private readonly fabricTex: THREE.CanvasTexture;
  private readonly skinTex: THREE.CanvasTexture;
  private readonly slideTex: THREE.CanvasTexture;
  private readonly metalTex: THREE.CanvasTexture;
  private readonly walnutTex: THREE.CanvasTexture;
  private readonly flashTex: THREE.CanvasTexture;
  private readonly reticleTex: THREE.CanvasTexture;

  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(54, Math.max(0.2, aspect), 0.01, 5.0);
    this.camera.position.set(0, 0, 0);

    // Rich three-point night-ops illumination + rim fill so chamfered steel & tritium pop
    const hemi = new THREE.HemisphereLight(0x9bc7ff, 0x334155, 1.65);
    const key = new THREE.DirectionalLight(0xf1f6ff, 2.05);
    key.position.set(0.75, 1.25, 1.35);
    const warmRim = new THREE.DirectionalLight(0xffb866, 0.85);
    warmRim.position.set(-1.1, -0.2, -0.65);

    this.flashLight = new THREE.PointLight(0xffb44c, 0, 2.2, 2);
    this.flashLight.position.set(0.1, -0.02, -0.58);

    this.flashTex = makeCanvasFlashTexture();
    this.reticleTex = makeReflexReticleTexture();
    this.fabricTex = makeFabricTexture();
    this.skinTex = makeInfectedSkinTexture();
    this.slideTex = makeBrushedMetalTexture('#64748b', true);
    this.metalTex = makeBrushedMetalTexture('#475569', false);
    this.walnutTex = makeWalnutTexture();

    this.watchCanvas = document.createElement('canvas');
    this.watchCanvas.width = 96;
    this.watchCanvas.height = 96;
    this.watchCtx = this.watchCanvas.getContext('2d');
    this.watchTex = new THREE.CanvasTexture(this.watchCanvas);
    this.watchTex.colorSpace = THREE.SRGBColorSpace;
    this.watchFaceMat = new THREE.MeshBasicMaterial({ map: this.watchTex });

    this.ammoCanvas = document.createElement('canvas');
    this.ammoCanvas.width = 128;
    this.ammoCanvas.height = 56;
    this.ammoCtx = this.ammoCanvas.getContext('2d');
    this.ammoTex = new THREE.CanvasTexture(this.ammoCanvas);
    this.ammoTex.colorSpace = THREE.SRGBColorSpace;

    this.ownedTextures.push(
      this.flashTex,
      this.reticleTex,
      this.fabricTex,
      this.skinTex,
      this.slideTex,
      this.metalTex,
      this.walnutTex,
      this.watchTex,
      this.ammoTex
    );

    this.scene.add(hemi, key, warmRim, this.flashLight, this.root);

    this.buildMuzzleFlashGroup(this.pistolFlashGroup, this.pistolFlashMats, 0.16, 0.08);
    this.buildMuzzleFlashGroup(this.shotgunFlashGroup, this.shotgunFlashMats, 0.34, 0.15);

    // Subtle underbarrel emerald tactical laser beam for pistol ADS
    const laserGeo = new THREE.CylinderGeometry(0.0012, 0.0012, 1.8, 6);
    laserGeo.rotateX(Math.PI * 0.5);
    laserGeo.translate(0, 0, -0.9);
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pistolLaser = new THREE.Mesh(laserGeo, laserMat);
    this.pistolLaser.visible = false;

    this.buildHandsRig();
    this.buildPistolRig();
    this.buildShotgunRig();
    this.buildExtraToolRigs();
    this.buildC4Clacker();
    this.buildBinocularsRig();
    this.buildOrderArmRig();
    this.initShellPools();

    this.root.add(
      this.handsRig,
      this.pistolRig,
      this.shotgunRig,
      this.syringeRig,
      this.crossbowRig,
      this.flareRig,
      this.c4Clacker,
      this.binocularsRig,
      this.orderArmGroup
    );
    this.setAmmo(12, 12);
    this.drawWatch('shadow');
    this.applyWeaponVisibility('none');
  }

  private buildExtraToolRigs(): void {
    const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.65, metalness: 0.25 });
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.052), dark);
    grip.position.set(0, -0.06, 0.04);
    grip.rotation.x = 0.28;

    // 1. Berserk Syringe Rifle (purple-violet glowing pressurized vial!)
    const sBody = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.058, 0.28), steel);
    const sVial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.11, 10),
      new THREE.MeshBasicMaterial({ color: 0xc084fc })
    );
    sVial.rotation.x = Math.PI * 0.5;
    sVial.position.set(0, 0.038, -0.04);
    const sNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.008, 0.12, 6), steel);
    sNeedle.rotation.x = Math.PI * 0.5;
    sNeedle.position.set(0, 0.006, -0.19);
    const sSight = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.03), dark);
    sSight.position.set(0, 0.052, 0.05);
    this.syringeRig.add(grip.clone(), sBody, sVial, sNeedle, sSight);

    // 2. Scrap Harpoon Crossbow (wide bow arms + cyan-tipped bolt!)
    const cStock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.05, 0.34), dark);
    const cArmL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.032), steel);
    cArmL.position.set(-0.085, 0.01, -0.13);
    cArmL.rotation.y = 0.35;
    const cArmR = cArmL.clone();
    cArmR.position.x = 0.085;
    cArmR.rotation.y = -0.35;
    const cBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.24, 6),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    cBolt.rotation.x = Math.PI * 0.5;
    cBolt.position.set(0, 0.032, -0.12);
    this.crossbowRig.add(grip.clone(), cStock, cArmL, cArmR, cBolt);

    // 3. Incendiary Flare Gun (chunky bright hazard-orange break-action launcher!)
    const fBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.068, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.48, metalness: 0.2 })
    );
    const fBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.17, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.25 })
    );
    fBarrel.rotation.x = Math.PI * 0.5;
    fBarrel.position.set(0, 0.012, -0.09);
    const fCore = new THREE.Mesh(
      new THREE.CircleGeometry(0.02, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    fCore.position.set(0, 0.012, -0.176);
    fCore.rotation.y = Math.PI;
    this.flareRig.add(grip.clone(), fBody, fBarrel, fCore);
  }

  private initShellPools(): void {
    for (let i = 0; i < BRASS_POOL_COUNT; i++) {
      const mesh = new THREE.Mesh(this.shellGeo, this.brassMat);
      mesh.scale.setScalar(0.84);
      mesh.visible = false;
      this.scene.add(mesh);
      this.brassShells.push({
        mesh,
        active: false,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        age: 1,
        maxAge: 0.55,
      });
    }
    for (let i = 0; i < HULL_POOL_COUNT; i++) {
      const mesh = new THREE.Mesh(this.shellGeo, this.hullMat);
      mesh.scale.setScalar(1.48);
      mesh.visible = false;
      this.scene.add(mesh);
      this.hullShells.push({
        mesh,
        active: false,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        age: 1,
        maxAge: 0.58,
      });
    }
  }

  /** Crossed 3-plane additive volumetric muzzle flash (fable52-fps-repro style). */
  private buildMuzzleFlashGroup(
    group: THREE.Group,
    matsOut: THREE.MeshBasicMaterial[],
    length: number,
    width: number
  ): void {
    for (let k = 0; k < 3; k++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.flashTex,
        color: 0xffd180,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      matsOut.push(mat);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(k < 2 ? length : width * 1.45, k < 2 ? width : width * 1.45),
        mat
      );
      if (k < 2) {
        plane.rotation.order = 'ZYX';
        plane.rotation.set(0, Math.PI * 0.5, k * Math.PI * 0.5);
        plane.position.z = -length * 0.42;
      } else {
        plane.position.z = -0.02;
      }
      group.add(plane);
    }
    group.visible = false;
  }

  private drawWatch(mode: 'shadow' | 'exposed' | 'caution' | 'alert'): void {
    if (this.lastWatchKey === mode || !this.watchCtx) return;
    this.lastWatchKey = mode;
    const ctx = this.watchCtx;
    const color =
      mode === 'alert'
        ? '#ef4444'
        : mode === 'caution'
          ? '#f59e0b'
          : mode === 'shadow'
            ? '#34d399'
            : '#38bdf8';
    const label =
      mode === 'alert'
        ? 'ALERT'
        : mode === 'caution'
          ? 'WARN'
          : mode === 'shadow'
            ? 'HIDE'
            : 'OPEN';

    ctx.fillStyle = '#040a10';
    ctx.fillRect(0, 0, 96, 96);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(48, 48, 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '900 18px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, 48, 38);

    // Stylized EKG pulse line
    ctx.beginPath();
    const spike = mode === 'alert' ? 18 : mode === 'caution' ? 13 : 8;
    ctx.moveTo(14, 62);
    ctx.lineTo(30, 62);
    ctx.lineTo(38, 62 - spike);
    ctx.lineTo(46, 62 + spike * 0.7);
    ctx.lineTo(54, 62);
    ctx.lineTo(82, 62);
    ctx.stroke();

    this.watchTex.needsUpdate = true;
    this.watchRingMat.color.set(color);
  }

  public setAmmo(ammo: number, maxAmmo: number): void {
    const safeAmmo = Math.max(0, Math.floor(ammo));
    const safeMax = Math.max(1, Math.floor(maxAmmo));
    const key = `${safeAmmo}/${safeMax}`;
    if (key === this.lastAmmoKey || !this.ammoCtx) return;
    this.lastAmmoKey = key;

    const ctx = this.ammoCtx;
    const low = safeAmmo <= Math.max(2, Math.floor(safeMax * 0.25));
    const accent = low ? '#ff4a30' : '#39e6d0';
    ctx.fillStyle = '#02070a';
    ctx.fillRect(0, 0, 128, 56);
    ctx.fillStyle = accent;
    ctx.font = '900 40px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(safeAmmo).padStart(2, '0'), 78, 30);

    // Side charge pips
    for (let k = 0; k < 6; k++) {
      ctx.globalAlpha = safeAmmo > (k * safeMax) / 6 ? 1 : 0.18;
      ctx.fillRect(88 + (k % 2) * 16, 10 + Math.floor(k / 2) * 13, 12, 9);
    }
    ctx.globalAlpha = 1;
    this.ammoTex.needsUpdate = true;
  }

  public setEnvironment(envMap: THREE.Texture | null): void {
    this.scene.environment = envMap;
    this.scene.environmentIntensity = envMap ? 1.15 : 0;
  }

  private buildForearm(side: -1 | 1, withWatch = false, gripping = false): THREE.Group {
    const g = new THREE.Group();
    const sleeveMat = new THREE.MeshStandardMaterial({
      map: this.fabricTex,
      roughness: 0.88,
      metalness: 0.05,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x1b2127,
      roughness: 0.62,
      metalness: 0.26,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.72,
      metalness: 0.14,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      map: this.skinTex,
      roughness: 0.62,
      metalness: 0.04,
      emissive: 0x0d2b19,
      emissiveIntensity: 0.42,
    });
    const veinMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.82,
    });
    const clawMat = new THREE.MeshStandardMaterial({
      color: 0x14181b,
      roughness: 0.32,
      metalness: 0.35,
    });

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.058, 0.3, 12), sleeveMat);
    sleeve.rotation.x = Math.PI * 0.5;
    sleeve.position.set(0, -0.004, 0.15);

    const cuffRoll = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0085, 8, 16), sleeveMat);
    cuffRoll.position.set(0, -0.003, 0.015);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.052, 10), skinMat);
    wrist.rotation.x = Math.PI * 0.5;
    wrist.position.set(0, -0.004, -0.012);

    const wristStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.04, 0.02, 10), strapMat);
    wristStrap.rotation.x = Math.PI * 0.5;
    wristStrap.position.set(0, -0.003, -0.025);

    if (withWatch && side === -1) {
      const watchGroup = new THREE.Group();
      watchGroup.position.set(0.014, 0.038, -0.008);
      watchGroup.rotation.set(-0.34, 0.18, -0.35);

      const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.023, 0.01, 16), strapMat);
      const faceMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.0115, 16), this.watchFaceMat);
      faceMesh.rotation.y = Math.PI * 0.5;
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0022, 6, 18), this.watchRingMat);
      ringMesh.rotation.x = Math.PI * 0.5;
      ringMesh.position.y = 0.006;
      watchGroup.add(caseMesh, faceMesh, ringMesh);
      g.add(watchGroup);
    }

    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.028, 0.076, 2, 0.008), gloveMat);
    palm.position.set(0, -0.002, -0.056);

    const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.072, 8), strapMat);
    knuckleBar.rotation.z = Math.PI * 0.5;
    knuckleBar.position.set(0, 0.011, -0.088);

    const vein1 = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.003, 0.082), veinMat);
    vein1.position.set(side * -0.011, 0.015, -0.044);
    vein1.rotation.y = side * 0.12;
    const vein2 = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.003, 0.062), veinMat);
    vein2.position.set(side * 0.012, 0.014, -0.052);
    vein2.rotation.y = side * -0.18;

    g.add(sleeve, cuffRoll, wrist, wristStrap, palm, knuckleBar, vein1, vein2);

    const fingerSpecs = [
      { x: -0.026, len1: 0.032, len2: 0.025, splay: 0.11, curl: -0.18 },
      { x: -0.009, len1: 0.037, len2: 0.029, splay: 0.03, curl: -0.22 },
      { x: 0.009, len1: 0.036, len2: 0.028, splay: -0.04, curl: -0.26 },
      { x: 0.025, len1: 0.029, len2: 0.022, splay: -0.11, curl: -0.32 },
    ];
    for (const f of fingerSpecs) {
      const fx = f.x * (side === 1 ? 1 : -1);
      const basePivot = new THREE.Group();
      basePivot.position.set(fx, 0.002, -0.092);
      basePivot.rotation.set(
        gripping ? -1.32 : f.curl,
        gripping ? f.splay * 0.15 * side : f.splay * side,
        0
      );

      const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0072, f.len1, 7), skinMat);
      seg1.rotation.x = Math.PI * 0.5;
      seg1.position.z = -f.len1 * 0.5;
      basePivot.add(seg1);

      const tipPivot = new THREE.Group();
      tipPivot.position.z = -f.len1;
      tipPivot.rotation.x = gripping ? -1.18 : -0.38;
      const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.006, f.len2, 7), skinMat);
      seg2.rotation.x = Math.PI * 0.5;
      seg2.position.z = -f.len2 * 0.5;

      const claw = new THREE.Mesh(
        new THREE.ConeGeometry(0.0044, gripping ? 0.012 : 0.019, 6),
        clawMat
      );
      claw.rotation.x = -Math.PI * 0.56;
      claw.position.set(0, -0.003, -f.len2 - (gripping ? 0.003 : 0.006));

      tipPivot.add(seg2, claw);
      basePivot.add(tipPivot);
      g.add(basePivot);
    }

    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(side * -0.038, -0.006, -0.062);
    thumbPivot.rotation.set(gripping ? -0.38 : -0.12, side * (gripping ? 0.78 : 0.52), 0);
    const tSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.0082, 0.032, 7), skinMat);
    tSeg1.rotation.x = Math.PI * 0.5;
    tSeg1.position.z = -0.016;
    const tClaw = new THREE.Mesh(
      new THREE.ConeGeometry(0.0048, gripping ? 0.011 : 0.016, 6),
      clawMat
    );
    tClaw.rotation.x = -Math.PI * 0.52;
    tClaw.position.set(0, -0.002, -0.035);
    thumbPivot.add(tSeg1, tClaw);
    g.add(thumbPivot);

    return g;
  }

  private buildHandsRig(): void {
    this.leftArmGroup.add(this.buildForearm(-1, true));
    this.rightArmGroup.add(this.buildForearm(1, false));
    this.handsRig.add(this.leftArmGroup, this.rightArmGroup);

    // Two pre-allocated additive claw-slash smear arcs for punchy bites (ZERO alloc on attack!)
    const smearGeo = new THREE.PlaneGeometry(0.28, 0.065);
    const smearAngles = [
      { z: 0.58, y: -0.02, col: 0x86efac },
      { z: -0.44, y: 0.03, col: 0xfef08a },
    ];
    for (const cfg of smearAngles) {
      const mat = new THREE.MeshBasicMaterial({
        color: cfg.col,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(smearGeo, mat);
      mesh.position.set(0, cfg.y, -0.34);
      mesh.rotation.z = cfg.z;
      mesh.visible = false;
      this.handsRig.add(mesh);
      this.slashSmears.push({ mesh, mat });
    }
  }

  private buildPistolRig(): void {
    const slideMat = new THREE.MeshStandardMaterial({
      map: this.slideTex,
      roughness: 0.28,
      metalness: 0.76,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x242c37,
      roughness: 0.68,
      metalness: 0.2,
    });
    const suppressorMat = new THREE.MeshStandardMaterial({
      map: this.metalTex,
      color: 0x3f4c5d,
      roughness: 0.36,
      metalness: 0.72,
    });
    const opticHousingMat = new THREE.MeshStandardMaterial({
      color: 0x161b23,
      roughness: 0.38,
      metalness: 0.7,
    });
    const lensMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const reticleMat = new THREE.MeshBasicMaterial({
      map: this.reticleTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0x6ee7b7,
    });
    const boreMat = new THREE.MeshBasicMaterial({ color: 0x050709 });
    const ammoScreenMat = new THREE.MeshBasicMaterial({ map: this.ammoTex });

    const gun = new THREE.Group();

    // Chamfered polymer frame, trigger guard & grip
    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.024, 0.195, 2, 0.004), frameMat);
    frame.position.set(0, -0.008, -0.055);
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.031, 0.105, 0.044, 2, 0.006), frameMat);
    grip.position.set(0, -0.062, 0.02);
    grip.rotation.x = 0.24;
    const guardBottom = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.007, 0.054, 1, 0.002), frameMat);
    guardBottom.position.set(0, -0.042, -0.032);
    const guardFront = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.026, 0.009, 1, 0.002), frameMat);
    guardFront.position.set(0, -0.029, -0.056);

    // Underbarrel tactical laser box
    const laserBox = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.019, 0.054, 2, 0.003), opticHousingMat);
    laserBox.position.set(0, -0.025, -0.11);
    const laserLens = new THREE.Mesh(
      new THREE.SphereGeometry(0.0038, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );
    laserLens.position.set(0, -0.025, -0.138);
    this.pistolLaser.position.set(0, -0.025, -0.139);

    // Chamfered brushed steel slide with Picatinny teeth & ejection port
    const slideBody = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.029, 0.188, 2, 0.005), slideMat);
    slideBody.position.set(0, 0.015, -0.052);
    const slideDeck = new THREE.Mesh(new RoundedBoxGeometry(0.025, 0.008, 0.184, 2, 0.002), slideMat);
    slideDeck.position.set(0, 0.031, -0.052);

    // Crisp Picatinny rail teeth along top slide forward of optic
    for (let i = 0; i < 6; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0035, 0.007), opticHousingMat);
      tooth.position.set(0, 0.035, -0.048 - i * 0.014);
      this.pistolSlide.add(tooth);
    }

    const port = new THREE.Mesh(
      new RoundedBoxGeometry(0.014, 0.012, 0.042, 1, 0.002),
      new THREE.MeshStandardMaterial({ color: 0x0f1419, roughness: 0.36, metalness: 0.85 })
    );
    port.position.set(0.01, 0.024, -0.046);

    // Diegetic cyan/crimson ammo readout mounted cleanly on left rear side of slide
    const ammoPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.014), ammoScreenMat);
    ammoPlate.position.set(-0.0168, 0.016, -0.015);
    ammoPlate.rotation.y = -Math.PI * 0.5;

    // Open-frame Mini Reflex Sight (RMR) with additive canvas reticle sprite aligned dead-center (0, 0.050)
    const rmrBase = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.008, 0.04, 1, 0.002), opticHousingMat);
    rmrBase.position.set(0, 0.037, 0.008);
    const rmrLeft = new THREE.Mesh(new RoundedBoxGeometry(0.0038, 0.026, 0.026, 1, 0.001), opticHousingMat);
    rmrLeft.position.set(-0.013, 0.052, 0.008);
    const rmrRight = rmrLeft.clone();
    rmrRight.position.x = 0.013;
    const rmrTop = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.0038, 0.026, 1, 0.001), opticHousingMat);
    rmrTop.position.set(0, 0.065, 0.008);
    const rmrGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.023, 0.024), lensMat);
    rmrGlass.position.set(0, 0.052, 0.008);
    const rmrReticle = new THREE.Mesh(new THREE.PlaneGeometry(0.013, 0.013), reticleMat);
    rmrReticle.position.set(0, 0.050, 0.009);

    const frontSight = new THREE.Mesh(new RoundedBoxGeometry(0.0045, 0.009, 0.01, 1, 0.001), opticHousingMat);
    frontSight.position.set(0, 0.037, -0.136);

    this.pistolSlide.add(
      slideBody,
      slideDeck,
      port,
      ammoPlate,
      rmrBase,
      rmrLeft,
      rmrRight,
      rmrTop,
      rmrGlass,
      rmrReticle,
      frontSight
    );

    // Knurled cylindrical suppressor with baffle rings & dark recessed muzzle bore
    const suppressor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.175, 16),
      suppressorMat
    );
    suppressor.rotation.x = Math.PI * 0.5;
    suppressor.position.set(0, 0.015, -0.23);

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 12), boreMat);
    bore.rotation.x = Math.PI * 0.5;
    bore.position.set(0, 0.015, -0.318);

    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0174, 0.0174, 0.008, 16),
        opticHousingMat
      );
      band.rotation.x = Math.PI * 0.5;
      band.position.set(0, 0.015, -0.175 - i * 0.048);
      gun.add(band);
    }

    this.pistolFlashGroup.position.set(0, 0.015, -0.328);

    const rHand = this.buildForearm(1, false, true);
    rHand.position.set(0.022, -0.088, 0.098);
    rHand.rotation.set(0.12, -0.12, -0.18);
    rHand.scale.setScalar(0.84);

    const lHand = this.buildForearm(-1, true, true);
    lHand.position.set(-0.042, -0.094, 0.078);
    lHand.rotation.set(0.14, 0.28, 0.26);
    lHand.scale.setScalar(0.82);

    gun.add(
      frame,
      grip,
      guardBottom,
      guardFront,
      laserBox,
      laserLens,
      this.pistolLaser,
      this.pistolSlide,
      suppressor,
      bore,
      this.pistolFlashGroup,
      rHand,
      lHand
    );
    this.pistolRig.add(gun);
  }

  private buildShotgunRig(): void {
    const steel = new THREE.MeshStandardMaterial({
      map: this.metalTex,
      color: 0x566478,
      roughness: 0.3,
      metalness: 0.78,
    });
    const heatShieldMat = new THREE.MeshStandardMaterial({
      color: 0x222933,
      roughness: 0.42,
      metalness: 0.72,
    });
    const walnut = new THREE.MeshStandardMaterial({
      map: this.walnutTex,
      roughness: 0.62,
      metalness: 0.06,
    });
    const tritium = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const ammoScreenMat = new THREE.MeshBasicMaterial({ map: this.ammoTex });

    const sg = new THREE.Group();

    const receiver = new THREE.Mesh(new RoundedBoxGeometry(0.044, 0.056, 0.245, 2, 0.006), steel);
    receiver.position.set(0, 0, -0.03);

    // Diegetic ammo readout strip mounted on left rear receiver
    const ammoPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.018), ammoScreenMat);
    ammoPlate.position.set(-0.023, 0.014, 0.04);
    ammoPlate.rotation.y = -Math.PI * 0.5;

    // 4-shell tactical side-saddle on left receiver
    const saddlePlate = new THREE.Mesh(new RoundedBoxGeometry(0.008, 0.038, 0.115, 1, 0.002), heatShieldMat);
    saddlePlate.position.set(-0.025, 0.002, -0.045);
    sg.add(saddlePlate);
    for (let i = 0; i < 4; i++) {
      const sz = -0.086 + i * 0.027;
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.036, 8), this.hullMat);
      hull.position.set(-0.031, 0.006, sz);
      const brass = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0078, 0.011, 8), this.brassMat);
      brass.position.set(-0.031, -0.013, sz);
      sg.add(hull, brass);
    }

    const stock = new THREE.Mesh(new RoundedBoxGeometry(0.038, 0.074, 0.24, 2, 0.008), walnut);
    stock.position.set(0, -0.03, 0.16);
    stock.rotation.x = 0.14;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.52, 14), steel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.018, -0.37);

    const heatShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0178, 0.0178, 0.34, 14, 1, true, -Math.PI * 0.55, Math.PI * 1.1),
      heatShieldMat
    );
    heatShield.rotation.x = Math.PI * 0.5;
    heatShield.position.set(0, 0.019, -0.31);

    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.44, 12), steel);
    magTube.rotation.x = Math.PI * 0.5;
    magTube.position.set(0, -0.014, -0.33);

    const ghostRing = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0024, 8, 16), heatShieldMat);
    ghostRing.position.set(0, 0.042, 0.06);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 8), tritium);
    bead.position.set(0, 0.038, -0.61);

    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.023, 0.16, 12), walnut);
    pump.rotation.x = Math.PI * 0.5;
    pump.position.set(0, -0.014, -0.30);
    const lHand = this.buildForearm(-1, true, true);
    lHand.position.set(-0.036, -0.088, -0.175);
    lHand.rotation.set(0.18, 0.24, 0.28);
    lHand.scale.setScalar(0.84);
    this.shotgunPump.add(pump, lHand);

    const rHand = this.buildForearm(1, false, true);
    rHand.position.set(0.034, -0.095, 0.148);
    rHand.rotation.set(0.14, -0.1, -0.14);
    rHand.scale.setScalar(0.84);

    this.shotgunFlashGroup.position.set(0, 0.018, -0.65);

    sg.add(
      receiver,
      ammoPlate,
      stock,
      barrel,
      magTube,
      heatShield,
      ghostRing,
      bead,
      this.shotgunPump,
      rHand,
      this.shotgunFlashGroup
    );
    this.shotgunRig.add(sg);
  }

  private buildC4Clacker(): void {
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(0.064, 0.11, 0.034, 2, 0.006),
      new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.65, metalness: 0.25 })
    );
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.004, 0.09, 6),
      new THREE.MeshStandardMaterial({ color: 0x1e242a, roughness: 0.4, metalness: 0.8 })
    );
    antenna.position.set(0.018, 0.095, 0);
    const btn = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.022, 0.018),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.78,
        roughness: 0.35,
      })
    );
    btn.position.set(0, 0.022, 0.018);
    this.c4Clacker.add(body, antenna, btn);
    this.c4Clacker.visible = false;
  }

  private buildBinocularsRig(): void {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1b222c,
      roughness: 0.72,
      metalness: 0.25,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.36,
      metalness: 0.76,
    });
    const lensRimMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const glassMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      map: this.fabricTex,
      color: 0x4b5d47,
      roughness: 0.88,
    });

    for (const s of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.044, 0.14, 14, 1, true), bodyMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(s * 0.062, 0, -0.02);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0026, 8, 22), lensRimMat);
      rim.position.set(s * 0.062, 0, 0.052);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.030, 18), glassMat);
      lens.position.set(s * 0.062, 0, 0.051);
      const thumbGrip = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.05, 0.064, 2, 0.008), gripMat);
      thumbGrip.position.set(s * 0.108, -0.024, -0.01);
      thumbGrip.rotation.z = s * 0.25;
      this.binocularsRig.add(barrel, rim, lens, thumbGrip);
    }
    const bridge = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.022, 0.048, 2, 0.004), metalMat);
    bridge.position.set(0, 0.008, -0.015);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 10), metalMat);
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(0, 0.02, -0.015);
    this.binocularsRig.add(bridge, dial);
    this.binocularsRig.position.set(0, -0.24, -0.26);
    this.binocularsRig.visible = false;
  }

  private buildOrderArmRig(): void {
    const sleeveMat = new THREE.MeshStandardMaterial({
      map: this.fabricTex,
      color: 0x3b4d38,
      roughness: 0.88,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      map: this.skinTex,
      roughness: 0.72,
    });
    const cuffGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const sleeve = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.054, 0.22, 2, 0.012), sleeveMat);
    sleeve.position.set(0, -0.006, 0.11);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.0036, 8, 20), cuffGlowMat);
    cuff.position.set(0, -0.004, 0.0);
    cuff.name = '__order_cuff__';
    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.034, 0.064, 2, 0.008), skinMat);
    palm.position.set(0, -0.004, -0.03);
    // Crisp two-finger tactical pointing gesture!
    const fingerGeo = new THREE.CylinderGeometry(0.007, 0.008, 0.072, 7);
    fingerGeo.rotateX(Math.PI * 0.5);
    const idxFinger = new THREE.Mesh(fingerGeo, skinMat);
    idxFinger.position.set(-0.01, 0.008, -0.088);
    const midFinger = new THREE.Mesh(fingerGeo, skinMat);
    midFinger.position.set(0.008, 0.007, -0.084);
    const curlHand = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.022, 0.026, 1, 0.005), skinMat);
    curlHand.position.set(0.018, -0.012, -0.054);

    this.orderArmGroup.add(sleeve, cuff, palm, idxFinger, midFinger, curlHand);
    this.orderArmGroup.userData.cuffMat = cuffGlowMat;
    this.orderArmGroup.position.set(-0.28, -0.30, -0.30);
    this.orderArmGroup.visible = false;
  }

  private spawnShellCasing(isShotgun: boolean): void {
    const pool = isShotgun ? this.hullShells : this.brassShells;
    const slot = isShotgun
      ? pool[this.hullCursor++ % pool.length]
      : pool[this.brassCursor++ % pool.length];
    const startX = THREE.MathUtils.lerp(0.16, 0.03, this.aimBlend);
    const startY = THREE.MathUtils.lerp(-0.11, -0.02, this.aimBlend);
    slot.mesh.position.set(startX, startY, -0.25);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.visible = true;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = isShotgun ? 0.56 : 0.48;
    slot.vel.set(0.55 + Math.random() * 0.35, 0.45 + Math.random() * 0.28, 0.12 + Math.random() * 0.16);
    slot.rotVel.set(12 + Math.random() * 8, 9 + Math.random() * 8, 14);
  }

  private applyWeaponVisibility(w: WeaponId): void {
    this.handsRig.visible = w === 'none';
    this.pistolRig.visible = w === 'pistol';
    this.shotgunRig.visible = w === 'shotgun';
    this.syringeRig.visible = w === 'syringe';
    this.crossbowRig.visible = w === 'crossbow';
    this.flareRig.visible = w === 'flare';
  }

  public setVisible(v: boolean): void {
    this.visible = v;
  }

  public getTargetWeapon(): WeaponId {
    return this.targetWeapon;
  }

  public getActiveWeapon(): WeaponId {
    return this.activeWeapon;
  }

  /**
   * Switches active viewmodel weapon. Pass `immediate = true` on pickup/spawn so the weapon
   * snaps into view instantly with zero delay.
   */
  public setWeapon(weapon: WeaponId, immediate = false): void {
    if (immediate) {
      this.activeWeapon = weapon;
      this.targetWeapon = weapon;
      this.swapPhase = 0;
      this.applyWeaponVisibility(weapon);
      return;
    }
    if (weapon === this.targetWeapon && this.activeWeapon === weapon) return;
    this.targetWeapon = weapon;
    if (this.swapPhase <= 0) {
      this.swapPhase = 0.24;
    }
  }

  /** Pre-compiles every viewmodel shader program at mission start to eliminate first-shot hitching. */
  public warmUp(renderer: THREE.WebGLRenderer): void {
    const prevHands = this.handsRig.visible;
    const prevPistol = this.pistolRig.visible;
    const prevShotgun = this.shotgunRig.visible;
    const prevSyringe = this.syringeRig.visible;
    const prevCrossbow = this.crossbowRig.visible;
    const prevFlare = this.flareRig.visible;
    const prevClacker = this.c4Clacker.visible;
    const prevBinoc = this.binocularsRig.visible;
    const prevOrder = this.orderArmGroup.visible;
    const prevPFlash = this.pistolFlashGroup.visible;
    const prevSFlash = this.shotgunFlashGroup.visible;
    const prevLaser = this.pistolLaser.visible;
    const prevBrass = this.brassShells[0]?.mesh.visible ?? false;
    const prevHull = this.hullShells[0]?.mesh.visible ?? false;
    const prevSmears = this.slashSmears.map((s) => s.mesh.visible);

    this.handsRig.visible = true;
    this.pistolRig.visible = true;
    this.shotgunRig.visible = true;
    this.syringeRig.visible = true;
    this.crossbowRig.visible = true;
    this.flareRig.visible = true;
    this.c4Clacker.visible = true;
    this.binocularsRig.visible = true;
    this.orderArmGroup.visible = true;
    this.pistolFlashGroup.visible = true;
    this.shotgunFlashGroup.visible = true;
    this.pistolLaser.visible = true;
    if (this.brassShells[0]) this.brassShells[0].mesh.visible = true;
    if (this.hullShells[0]) this.hullShells[0].mesh.visible = true;
    for (const s of this.slashSmears) s.mesh.visible = true;

    renderer.compile(this.scene, this.camera);

    this.handsRig.visible = prevHands;
    this.pistolRig.visible = prevPistol;
    this.shotgunRig.visible = prevShotgun;
    this.syringeRig.visible = prevSyringe;
    this.crossbowRig.visible = prevCrossbow;
    this.flareRig.visible = prevFlare;
    this.c4Clacker.visible = prevClacker;
    this.binocularsRig.visible = prevBinoc;
    this.orderArmGroup.visible = prevOrder;
    this.pistolFlashGroup.visible = prevPFlash;
    this.shotgunFlashGroup.visible = prevSFlash;
    this.pistolLaser.visible = prevLaser;
    if (this.brassShells[0]) this.brassShells[0].mesh.visible = prevBrass;
    if (this.hullShells[0]) this.hullShells[0].mesh.visible = prevHull;
    this.slashSmears.forEach((s, i) => {
      s.mesh.visible = prevSmears[i];
    });
  }

  public setStealthState(suspicion: number, inShadow: boolean, alerted: boolean): void {
    this.stealthSuspicion = suspicion;
    this.stealthInShadow = inShadow;
    this.stealthAlerted = alerted;
  }

  public setScanning(scanning: boolean): void {
    this.scanning = scanning;
  }

  public setLensActive(active: boolean): void {
    this.lensActive = active;
  }

  public setCompanionOrdering(slot: 'A' | 'B' | null): void {
    this.companionOrderSlot = slot;
    if (slot) {
      const cuffMat = this.orderArmGroup.userData.cuffMat as THREE.MeshBasicMaterial | undefined;
      if (cuffMat) cuffMat.color.setHex(slot === 'A' ? 0x38bdf8 : 0xf59e0b);
    }
  }

  public triggerOrderSnap(): void {
    this.orderSnapTimer = 0.24;
  }

  public triggerBite(): void {
    this.biteTimer = this.biteDuration;
  }

  public triggerFire(): void {
    const isShotgun = this.activeWeapon === 'shotgun';
    this.fireTimer = isShotgun ? 0.24 : 0.14;
    this.flashTimer = 0.068;
    if (isShotgun) {
      this.pumpTimer = 0.42;
    }
    this.spawnShellCasing(isShotgun);
  }

  public triggerLure(): void {
    this.lureTimer = 0.34;
  }

  public triggerDetonate(): void {
    this.clackerTimer = 0.46;
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00028, -0.045, 0.045);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00022, -0.035, 0.035);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.2, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  public update(
    dt: number,
    speed: number,
    isCrouching: boolean,
    isAiming: boolean,
    isSprinting: boolean
  ): void {
    const step = Math.min(Math.max(dt, 0.0001), 0.1);
    this.breathPhase += step * 2.1;

    // Update diegetic stealth wrist-watch readout only when state changes
    if (this.stealthAlerted || this.stealthSuspicion >= 0.7) {
      this.drawWatch('alert');
    } else if (this.stealthSuspicion >= 0.18) {
      this.drawWatch('caution');
    } else if (this.stealthInShadow) {
      this.drawWatch('shadow');
    } else {
      this.drawWatch('exposed');
    }

    // Weapon swap drop & raise
    let swapDropY = 0;
    if (this.swapPhase > 0) {
      this.swapPhase = Math.max(0, this.swapPhase - step);
      const t = this.swapPhase / 0.24;
      if (t <= 0.5 && this.activeWeapon !== this.targetWeapon) {
        this.activeWeapon = this.targetWeapon;
        this.applyWeaponVisibility(this.activeWeapon);
      }
      swapDropY = -Math.sin(t * Math.PI) * 0.2;
    }

    const aimTarget = isAiming && this.activeWeapon !== 'none' ? 1 : 0;
    this.aimBlend += (aimTarget - this.aimBlend) * (1 - Math.exp(-16 * step));
    this.crouchBlend += ((isCrouching ? 1 : 0) - this.crouchBlend) * (1 - Math.exp(-11 * step));
    this.sprintBlend += ((isSprinting && !isAiming ? 1 : 0) - this.sprintBlend) * (1 - Math.exp(-10 * step));
    this.lensBlend += ((this.lensActive ? 1 : 0) - this.lensBlend) * (1 - Math.exp(-14 * step));
    this.orderSnapTimer = Math.max(0, this.orderSnapTimer - step);
    const orderTarget = this.companionOrderSlot || this.orderSnapTimer > 0 ? 1 : 0;
    this.orderArmBlend += (orderTarget - this.orderArmBlend) * (1 - Math.exp(-16 * step));

    const swayDecay = Math.exp(-12 * step);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;

    const breathY = Math.sin(this.breathPhase) * 0.0028 * (1 - this.aimBlend * 0.85);
    const targetBobAmp = Math.min(1, speed / 5.5) * (isSprinting ? 1.35 : isCrouching ? 0.45 : 0.85);
    this.bobAmp += (targetBobAmp - this.bobAmp) * (1 - Math.exp(-10 * step));
    this.bobPhase += step * (isSprinting ? 11.5 : isCrouching ? 5.6 : 7.8) * Math.max(0.25, this.bobAmp);
    const bobScale = 1 - this.aimBlend * 0.9;
    const bx = Math.sin(this.bobPhase * 0.5) * 0.013 * this.bobAmp * bobScale;
    const by = -Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.015 * this.bobAmp * bobScale + breathY;

    this.biteTimer = Math.max(0, this.biteTimer - step);
    this.fireTimer = Math.max(0, this.fireTimer - step);
    this.pumpTimer = Math.max(0, this.pumpTimer - step);
    this.lureTimer = Math.max(0, this.lureTimer - step);
    this.clackerTimer = Math.max(0, this.clackerTimer - step);
    this.flashTimer = Math.max(0, this.flashTimer - step);

    // Update pooled shells (ZERO add/remove!)
    const updateShellPool = (pool: ShellSlot[]) => {
      for (let i = 0; i < pool.length; i++) {
        const sh = pool[i];
        if (!sh.active) continue;
        sh.age += step;
        if (sh.age >= sh.maxAge) {
          sh.active = false;
          sh.mesh.visible = false;
          continue;
        }
        sh.vel.y -= 3.6 * step;
        sh.mesh.position.addScaledVector(sh.vel, step);
        sh.mesh.rotation.x += sh.rotVel.x * step;
        sh.mesh.rotation.y += sh.rotVel.y * step;
        sh.mesh.rotation.z += sh.rotVel.z * step;
      }
    };
    updateShellPool(this.brassShells);
    updateShellPool(this.hullShells);

    const flashOn = this.flashTimer > 0;
    const flashNorm = flashOn ? this.flashTimer / 0.068 : 0;
    this.flashLight.intensity = flashOn ? (this.activeWeapon === 'shotgun' ? 8.5 : 5.2) * flashNorm : 0;

    // Tuck active weapon/hands down smoothly when raising 3D Recon Binoculars!
    const lensDropY = -this.lensBlend * 0.24;
    this.root.position.set(bx + this.swayX, by + this.swayY - this.crouchBlend * 0.028 + swapDropY + lensDropY, 0);

    // 3D Recon Binoculars rise directly into view
    if (this.lensBlend > 0.02) {
      this.binocularsRig.visible = true;
      this.binocularsRig.position.set(
        0,
        THREE.MathUtils.lerp(-0.24, -0.085, this.lensBlend) - lensDropY,
        THREE.MathUtils.lerp(-0.26, -0.22, this.lensBlend)
      );
      this.binocularsRig.rotation.set(THREE.MathUtils.lerp(0.45, -0.06, this.lensBlend), 0, 0);
    } else {
      this.binocularsRig.visible = false;
    }

    // Two-finger left-hand companion command arm (visible even with pistol/shotgun equipped!)
    if (this.orderArmBlend > 0.02) {
      this.orderArmGroup.visible = true;
      const snapThrust = this.orderSnapTimer > 0 ? Math.sin((this.orderSnapTimer / 0.24) * Math.PI) : 0;
      this.orderArmGroup.position.set(
        THREE.MathUtils.lerp(-0.34, -0.135, this.orderArmBlend),
        THREE.MathUtils.lerp(-0.28, -0.125, this.orderArmBlend) - lensDropY + snapThrust * 0.032,
        THREE.MathUtils.lerp(-0.18, -0.27, this.orderArmBlend) - snapThrust * 0.09
      );
      this.orderArmGroup.rotation.set(
        THREE.MathUtils.lerp(0.42, 0.06, this.orderArmBlend) - snapThrust * 0.22,
        -0.14,
        -0.08
      );
    } else {
      this.orderArmGroup.visible = false;
    }

    if (this.handsRig.visible) {
      const biteP = this.biteTimer > 0 ? 1 - this.biteTimer / this.biteDuration : 0;
      const biteT = this.biteTimer > 0 ? Math.sin(biteP * Math.PI) : 0;
      const slashSweep = this.biteTimer > 0 ? Math.sin(biteP * Math.PI * 1.35) : 0;
      const scanT = this.scanning ? 1 : 0;
      const lureT = this.lureTimer > 0 ? Math.sin((1 - this.lureTimer / 0.34) * Math.PI) : 0;
      const stalkY = -0.14 + this.crouchBlend * 0.025;
      const stalkZ = -0.31 - this.sprintBlend * 0.04;

      this.leftArmGroup.position.set(
        -0.195 + biteT * 0.13 + scanT * 0.08 + lureT * 0.07,
        stalkY + biteT * 0.07 + scanT * 0.065 + lureT * 0.055,
        stalkZ - biteT * 0.2 - scanT * 0.06 - lureT * 0.14
      );
      this.leftArmGroup.rotation.set(
        0.26 - biteT * 0.34 + scanT * 0.36 - lureT * 0.45,
        -0.26 + biteT * 0.42 + scanT * 0.25,
        0.22 - biteT * 0.32
      );

      this.rightArmGroup.position.set(
        0.205 - slashSweep * 0.19,
        stalkY + biteT * 0.095,
        stalkZ - biteT * 0.26
      );
      this.rightArmGroup.rotation.set(
        0.24 - biteT * 0.42,
        0.28 - slashSweep * 0.52,
        -0.18 + slashSweep * 0.45
      );

      // Animate crossed additive claw-slash smear arcs during lunge bite!
      const showSmear = this.biteTimer > 0 && biteP > 0.12 && biteP < 0.88;
      for (let i = 0; i < this.slashSmears.length; i++) {
        const sm = this.slashSmears[i];
        sm.mesh.visible = showSmear;
        if (showSmear) {
          sm.mat.opacity = Math.sin(((biteP - 0.12) / 0.76) * Math.PI) * 0.72;
          const dir = i === 0 ? 1 : -1;
          sm.mesh.position.x = dir * (biteP - 0.5) * 0.16;
          sm.mesh.scale.set(0.85 + biteT * 0.65, 1.0, 1);
        }
      }
    } else {
      for (const sm of this.slashSmears) sm.mesh.visible = false;
    }

    if (this.pistolRig.visible) {
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.14) * Math.PI) : 0;
      const px = THREE.MathUtils.lerp(0.155, 0.0, this.aimBlend);
      const py = THREE.MathUtils.lerp(-0.142, -0.050, this.aimBlend);
      const pz = THREE.MathUtils.lerp(-0.31, -0.24, this.aimBlend);
      this.pistolRig.position.set(px, py + fT * 0.011, pz + fT * 0.036);
      this.pistolRig.rotation.set(
        fT * 0.12 - this.sprintBlend * 0.22,
        THREE.MathUtils.lerp(-0.04, 0, this.aimBlend) + this.sprintBlend * 0.2,
        THREE.MathUtils.lerp(-0.025, 0, this.aimBlend) - this.crouchBlend * 0.04 * (1 - this.aimBlend)
      );
      this.pistolSlide.position.z = fT * 0.034;
      this.pistolLaser.visible = this.aimBlend > 0.35;
      this.pistolFlashGroup.visible = flashOn;
      if (flashOn) {
        this.pistolFlashGroup.rotation.z = this.bobPhase * 3.7;
        for (const m of this.pistolFlashMats) m.opacity = flashNorm;
      }
    }

    if (this.shotgunRig.visible) {
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.24) * Math.PI) : 0;
      const pumpProgress = this.pumpTimer > 0 ? 1 - this.pumpTimer / 0.42 : 0;
      const pumpRack =
        pumpProgress > 0.18 && pumpProgress < 0.9
          ? Math.sin(((pumpProgress - 0.18) / 0.72) * Math.PI)
          : 0;
      const sx = THREE.MathUtils.lerp(0.165, 0.0, this.aimBlend);
      const sy = THREE.MathUtils.lerp(-0.148, -0.044, this.aimBlend);
      const sz = THREE.MathUtils.lerp(-0.25, -0.18, this.aimBlend);
      this.shotgunRig.position.set(sx, sy + fT * 0.022, sz + fT * 0.072);
      this.shotgunRig.rotation.set(
        fT * 0.18 - pumpRack * 0.06 - this.sprintBlend * 0.2,
        THREE.MathUtils.lerp(-0.05, 0, this.aimBlend) + this.sprintBlend * 0.26,
        pumpRack * 0.14 - this.crouchBlend * 0.05 * (1 - this.aimBlend)
      );
      this.shotgunPump.position.z = pumpRack * 0.078;
      this.shotgunFlashGroup.visible = flashOn;
      if (flashOn) {
        this.shotgunFlashGroup.rotation.z = this.bobPhase * 2.9;
        for (const m of this.shotgunFlashMats) m.opacity = flashNorm;
      }
    }

    for (const extraRig of [this.syringeRig, this.crossbowRig, this.flareRig]) {
      if (!extraRig.visible) continue;
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.16) * Math.PI) : 0;
      const ex = THREE.MathUtils.lerp(0.15, 0.0, this.aimBlend);
      const ey = THREE.MathUtils.lerp(-0.145, -0.055, this.aimBlend);
      const ez = THREE.MathUtils.lerp(-0.3, -0.23, this.aimBlend);
      extraRig.position.set(ex, ey + fT * 0.015, ez + fT * 0.042);
      extraRig.rotation.set(
        fT * 0.14 - this.sprintBlend * 0.2,
        THREE.MathUtils.lerp(-0.04, 0, this.aimBlend) + this.sprintBlend * 0.2,
        THREE.MathUtils.lerp(-0.02, 0, this.aimBlend)
      );
    }

    if (this.clackerTimer > 0) {
      this.c4Clacker.visible = true;
      const ct = Math.sin((1 - this.clackerTimer / 0.46) * Math.PI);
      this.c4Clacker.position.set(-0.22, -0.32 + ct * 0.2, -0.34);
      this.c4Clacker.rotation.set(-0.15, 0.25, -0.08);
    } else {
      this.c4Clacker.visible = false;
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (!this.visible) return;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    for (const t of this.ownedTextures) t.dispose();
    this.shellGeo.dispose();
    this.brassMat.dispose();
    this.hullMat.dispose();
    this.watchFaceMat.dispose();
    this.watchRingMat.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
  }
}
