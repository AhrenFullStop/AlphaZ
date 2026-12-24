import * as THREE from 'three';
import type { WeaponId } from '../types';

function makeCanvasFlashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    g.addColorStop(0, 'rgba(255, 252, 226, 1)');
    g.addColorStop(0.26, 'rgba(255, 206, 102, 0.92)');
    g.addColorStop(0.58, 'rgba(255, 118, 28, 0.36)');
    g.addColorStop(1, 'rgba(255, 80, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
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
    // Fine horizontal brushed grain
    for (let y = 0; y < 128; y += 2) {
      const v = (y * 17) % 19;
      ctx.fillStyle = v > 10 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.065)';
      ctx.fillRect(0, y, 256, 1);
    }
    // Edge wear highlight along top bevel
    const bevel = ctx.createLinearGradient(0, 0, 0, 28);
    bevel.addColorStop(0, 'rgba(215,232,250,0.22)');
    bevel.addColorStop(1, 'rgba(215,232,250,0)');
    ctx.fillStyle = bevel;
    ctx.fillRect(0, 0, 256, 28);

    if (serrations) {
      for (let x = 18; x < 76; x += 9) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(x, 22, 4, 84);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 4, 22, 1.5, 84);
      }
      for (let x = 178; x < 224; x += 9) {
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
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
    // Rain grime blotches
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
    // Bioluminescent partial-immunity capillary veins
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

interface EjectedShell {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * Dedicated First-Person Viewmodel renderer (rendered into a cleared depth buffer pass
 * so hands/weapons NEVER clip world walls):
 * - 'none': Articulated infected hands, ripstop tactical cuffs, curved obsidian claws,
 *           and a diegetic stealth wrist-watch on Cole's left wrist (green/amber/crimson).
 * - 'pistol': Suppressed Tactical .22 with brushed serrated slide, open-frame RMR reflex
 *             red-dot sight (aligned dead-center in ADS), underbarrel emerald laser, blowback, & brass eject.
 * - 'shotgun': Trench Pump Shotgun with perforated heat shield, walnut pump rack,
 *              ghost-ring tritium sights, side-saddle brass shells, and shell ejection.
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
  private readonly watchFaceMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  private readonly watchRingMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

  private readonly pistolRig = new THREE.Group();
  private readonly pistolSlide = new THREE.Group();
  private readonly pistolLaser: THREE.Mesh;
  private readonly pistolFlash: THREE.Mesh;

  private readonly shotgunRig = new THREE.Group();
  private readonly shotgunPump = new THREE.Group();
  private readonly shotgunFlash: THREE.Mesh;

  private readonly c4Clacker = new THREE.Group();
  private readonly shells: EjectedShell[] = [];
  private readonly shellGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.022, 8);
  private readonly brassMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.28,
    metalness: 0.88,
  });
  private readonly hullMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.52,
    metalness: 0.12,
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

  private swayX = 0;
  private swayY = 0;
  private biteTimer = 0;
  private biteDuration = 0.30;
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

  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(54, Math.max(0.2, aspect), 0.01, 5.0);
    this.camera.position.set(0, 0, 0);

    // Rich three-point night-ops illumination so textures, bevels, and tritium pop crisply
    const hemi = new THREE.HemisphereLight(0x9bc7ff, 0x334155, 1.55);
    const key = new THREE.DirectionalLight(0xeef4ff, 1.9);
    key.position.set(0.75, 1.25, 1.35);
    const warmRim = new THREE.DirectionalLight(0xffb866, 0.72);
    warmRim.position.set(-1.1, -0.2, -0.65);

    this.flashLight = new THREE.PointLight(0xffb44c, 0, 2.0, 2);
    this.flashLight.position.set(0.1, -0.04, -0.58);

    this.flashTex = makeCanvasFlashTexture();
    this.fabricTex = makeFabricTexture();
    this.skinTex = makeInfectedSkinTexture();
    this.slideTex = makeBrushedMetalTexture('#5d6b7c', true);
    this.metalTex = makeBrushedMetalTexture('#45515f', false);
    this.walnutTex = makeWalnutTexture();
    this.ownedTextures.push(
      this.flashTex,
      this.fabricTex,
      this.skinTex,
      this.slideTex,
      this.metalTex,
      this.walnutTex
    );

    this.scene.add(hemi, key, warmRim, this.flashLight, this.root);

    this.pistolFlash = this.createFlashSprite(0.14);
    this.shotgunFlash = this.createFlashSprite(0.28);

    // Subtle underbarrel emerald tactical laser beam for pistol ADS
    const laserGeo = new THREE.CylinderGeometry(0.0012, 0.0012, 1.8, 6);
    laserGeo.rotateX(Math.PI * 0.5);
    laserGeo.translate(0, 0, -0.9);
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pistolLaser = new THREE.Mesh(laserGeo, laserMat);
    this.pistolLaser.visible = false;

    this.buildHandsRig();
    this.buildPistolRig();
    this.buildShotgunRig();
    this.buildC4Clacker();

    this.root.add(this.handsRig, this.pistolRig, this.shotgunRig, this.c4Clacker);
    this.applyWeaponVisibility('none');
  }

  private createFlashSprite(size: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.flashTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.visible = false;
    return m;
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
      roughness: 0.65,
      metalness: 0.22,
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

    // Tapered organic forearm sleeve + rolled cuff fold
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.058, 0.3, 12), sleeveMat);
    sleeve.rotation.x = Math.PI * 0.5;
    sleeve.position.set(0, -0.004, 0.15);

    const cuffRoll = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0085, 8, 16), sleeveMat);
    cuffRoll.position.set(0, -0.003, 0.015);

    // Exposed scarred wrist leading into fingerless tactical glove
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.052, 10), skinMat);
    wrist.rotation.x = Math.PI * 0.5;
    wrist.position.set(0, -0.004, -0.012);

    const wristStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.04, 0.02, 10), strapMat);
    wristStrap.rotation.x = Math.PI * 0.5;
    wristStrap.position.set(0, -0.003, -0.025);

    // Diegetic stealth wrist-watch on Cole's left wrist!
    if (withWatch && side === -1) {
      const watchGroup = new THREE.Group();
      watchGroup.position.set(0.014, 0.037, -0.008);
      watchGroup.rotation.set(-0.28, 0.18, -0.35);

      const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.01, 14), strapMat);
      const faceMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.011, 14), this.watchFaceMat);
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.0175, 0.0022, 6, 16), this.watchRingMat);
      ringMesh.rotation.x = Math.PI * 0.5;
      ringMesh.position.y = 0.0055;
      watchGroup.add(caseMesh, faceMesh, ringMesh);
      g.add(watchGroup);
    }

    // Sculpted palm + padded leather knuckle ridge
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.028, 0.076), gloveMat);
    palm.position.set(0, -0.002, -0.056);

    const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.072, 8), strapMat);
    knuckleBar.rotation.z = Math.PI * 0.5;
    knuckleBar.position.set(0, 0.011, -0.088);

    // Glowing emerald partial-immunity vein ridges across wrist & glove opening
    const vein1 = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.003, 0.082), veinMat);
    vein1.position.set(side * -0.011, 0.015, -0.044);
    vein1.rotation.y = side * 0.12;
    const vein2 = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.003, 0.062), veinMat);
    vein2.position.set(side * 0.012, 0.014, -0.052);
    vein2.rotation.y = side * -0.18;

    g.add(sleeve, cuffRoll, wrist, wristStrap, palm, knuckleBar, vein1, vein2);

    // 4 articulated 2-segment curved predatory fingers + obsidian claws
    // Negative rotation.x curls fingers naturally downward/inward!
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

    // Articulated opposable thumb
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
  }

  private buildPistolRig(): void {
    const slideMat = new THREE.MeshStandardMaterial({
      map: this.slideTex,
      roughness: 0.32,
      metalness: 0.62,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x262e39,
      roughness: 0.72,
      metalness: 0.16,
    });
    const suppressorMat = new THREE.MeshStandardMaterial({
      map: this.metalTex,
      color: 0x3b4756,
      roughness: 0.44,
      metalness: 0.54,
    });
    const opticHousingMat = new THREE.MeshStandardMaterial({
      color: 0x1a2029,
      roughness: 0.42,
      metalness: 0.58,
    });
    const lensMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const reflexDotMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

    const gun = new THREE.Group();

    // Polymer frame, underbarrel Picatinny rail, trigger guard & grip
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.19), frameMat);
    frame.position.set(0, -0.008, -0.055);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.105, 0.044), frameMat);
    grip.position.set(0, -0.062, 0.02);
    grip.rotation.x = 0.24;
    const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.052), frameMat);
    guardBottom.position.set(0, -0.042, -0.032);
    const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.009), frameMat);
    guardFront.position.set(0, -0.029, -0.056);

    // Underbarrel tactical laser module
    const laserBox = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.052), opticHousingMat);
    laserBox.position.set(0, -0.024, -0.11);
    const laserLens = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), reflexDotMat);
    laserLens.position.set(0, -0.024, -0.137);
    this.pistolLaser.position.set(0, -0.024, -0.138);

    // Brushed steel slide with beveled upper deck + ejection port (blowback animated!)
    const slideBody = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.026, 0.186), slideMat);
    slideBody.position.set(0, 0.014, -0.052);
    const slideTop = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.008, 0.184), slideMat);
    slideTop.position.set(0, 0.03, -0.052);
    const port = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.011, 0.042),
      new THREE.MeshStandardMaterial({ color: 0x0f1419, roughness: 0.4, metalness: 0.8 })
    );
    port.position.set(0.009, 0.024, -0.046);

    // Open-frame Mini Reflex Sight (RMR) with crystal window & glowing emerald reticle dot!
    // Reticle dot sits at y = 0.050, aligned to dead screen center in ADS!
    const rmrBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.007, 0.038), opticHousingMat);
    rmrBase.position.set(0, 0.037, 0.008);
    const rmrLeft = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.024, 0.024), opticHousingMat);
    rmrLeft.position.set(-0.0125, 0.051, 0.008);
    const rmrRight = rmrLeft.clone();
    rmrRight.position.x = 0.0125;
    const rmrTop = new THREE.Mesh(new THREE.BoxGeometry(0.029, 0.0038, 0.024), opticHousingMat);
    rmrTop.position.set(0, 0.063, 0.008);
    const rmrGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.022), lensMat);
    rmrGlass.position.set(0, 0.051, 0.008);
    const rmrDot = new THREE.Mesh(new THREE.SphereGeometry(0.0017, 8, 8), reflexDotMat);
    rmrDot.position.set(0, 0.050, 0.008);

    // Low-profile matte steel front blade (keeps RMR reflex dot crisp & single-point)
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.009, 0.01), opticHousingMat);
    frontSight.position.set(0, 0.037, -0.136);

    this.pistolSlide.add(
      slideBody,
      slideTop,
      port,
      rmrBase,
      rmrLeft,
      rmrRight,
      rmrTop,
      rmrGlass,
      rmrDot,
      frontSight
    );

    // Knurled cylindrical suppressor with baffle rings
    const suppressor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0155, 0.0155, 0.172, 16),
      suppressorMat
    );
    suppressor.rotation.x = Math.PI * 0.5;
    suppressor.position.set(0, 0.014, -0.228);

    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0168, 0.0168, 0.008, 16),
        opticHousingMat
      );
      band.rotation.x = Math.PI * 0.5;
      band.position.set(0, 0.014, -0.175 - i * 0.048);
      gun.add(band);
    }

    this.pistolFlash.position.set(0, 0.014, -0.33);

    // Two-handed tactical grip (curled gloved fingers wrapping the grip cleanly below sightline)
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
      this.pistolFlash,
      rHand,
      lHand
    );
    this.pistolRig.add(gun);
  }

  private buildShotgunRig(): void {
    const steel = new THREE.MeshStandardMaterial({
      map: this.metalTex,
      color: 0x4c5868,
      roughness: 0.36,
      metalness: 0.66,
    });
    const heatShieldMat = new THREE.MeshStandardMaterial({
      color: 0x262d36,
      roughness: 0.48,
      metalness: 0.64,
    });
    const walnut = new THREE.MeshStandardMaterial({
      map: this.walnutTex,
      roughness: 0.66,
      metalness: 0.06,
    });
    const tritium = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

    const sg = new THREE.Group();

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.056, 0.21), steel);
    receiver.position.set(0, 0, 0.01);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.078, 0.23), walnut);
    stock.position.set(0, -0.044, 0.19);
    stock.rotation.x = 0.22;

    // 4 Red/Brass 12-gauge shells mounted on receiver side-saddle
    for (let i = 0; i < 4; i++) {
      const sz = -0.055 + i * 0.032;
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.032, 8), this.hullMat);
      hull.position.set(-0.027, 0.004, sz);
      const brass = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 8), this.brassMat);
      brass.position.set(-0.027, -0.016, sz);
      sg.add(hull, brass);
    }

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0155, 0.56, 14), steel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.018, -0.35);

    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.44, 12), heatShieldMat);
    magTube.rotation.x = Math.PI * 0.5;
    magTube.position.set(0, -0.014, -0.29);

    const heatShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0195, 0.0195, 0.34, 12, 1, true, -Math.PI * 0.46, Math.PI * 0.92),
      heatShieldMat
    );
    heatShield.rotation.x = Math.PI * 0.5;
    heatShield.position.set(0, 0.02, -0.28);

    // Ghost-ring rear sight + front glowing tritium bead
    const ghostRing = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0024, 8, 16), heatShieldMat);
    ghostRing.position.set(0, 0.042, 0.06);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 8), tritium);
    bead.position.set(0, 0.038, -0.61);

    // Ribbed walnut pump forend + gripping left hand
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

    this.shotgunFlash.position.set(0, 0.018, -0.66);

    sg.add(receiver, stock, barrel, magTube, heatShield, ghostRing, bead, this.shotgunPump, rHand, this.shotgunFlash);
    this.shotgunRig.add(sg);
  }

  private buildC4Clacker(): void {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.064, 0.11, 0.034),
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

  private spawnShellCasing(isShotgun: boolean): void {
    const mat = isShotgun ? this.hullMat : this.brassMat;
    const mesh = new THREE.Mesh(this.shellGeo, mat);
    mesh.scale.setScalar(isShotgun ? 1.45 : 0.82);
    const startX = THREE.MathUtils.lerp(0.18, 0.03, this.aimBlend);
    const startY = THREE.MathUtils.lerp(-0.12, -0.02, this.aimBlend);
    mesh.position.set(startX, startY, -0.26);
    this.scene.add(mesh);
    this.shells.push({
      mesh,
      vel: new THREE.Vector3(0.55 + Math.random() * 0.35, 0.45 + Math.random() * 0.28, 0.12 + Math.random() * 0.16),
      rotVel: new THREE.Vector3(12 + Math.random() * 8, 9 + Math.random() * 8, 14),
      age: 0,
      maxAge: 0.55,
    });
  }

  private applyWeaponVisibility(w: WeaponId): void {
    this.handsRig.visible = w === 'none';
    this.pistolRig.visible = w === 'pistol';
    this.shotgunRig.visible = w === 'shotgun';
  }

  public setVisible(v: boolean): void {
    this.visible = v;
  }

  public setWeapon(weapon: WeaponId): void {
    if (weapon === this.targetWeapon) return;
    this.targetWeapon = weapon;
    if (this.swapPhase <= 0) {
      this.swapPhase = 0.28;
    }
  }

  public setStealthState(suspicion: number, inShadow: boolean, alerted: boolean): void {
    this.stealthSuspicion = suspicion;
    this.stealthInShadow = inShadow;
    this.stealthAlerted = alerted;
  }

  public setScanning(scanning: boolean): void {
    this.scanning = scanning;
  }

  public triggerBite(): void {
    this.biteTimer = this.biteDuration;
  }

  public triggerFire(): void {
    const isShotgun = this.activeWeapon === 'shotgun';
    this.fireTimer = isShotgun ? 0.24 : 0.14;
    this.flashTimer = 0.065;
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

    // Update diegetic stealth wrist-watch glow (emerald = hidden, amber = caution, pulsing red = spotted)
    const pulse = 0.72 + 0.28 * Math.sin(this.breathPhase * 4.5);
    if (this.stealthAlerted || this.stealthSuspicion >= 0.7) {
      this.watchFaceMat.color.setHex(0xef4444).multiplyScalar(pulse);
      this.watchRingMat.color.setHex(0xfca5a5);
    } else if (this.stealthSuspicion >= 0.18) {
      this.watchFaceMat.color.setHex(0xf59e0b);
      this.watchRingMat.color.setHex(0xfde68a);
    } else if (this.stealthInShadow) {
      this.watchFaceMat.color.setHex(0x10b981);
      this.watchRingMat.color.setHex(0x6ee7b7);
    } else {
      this.watchFaceMat.color.setHex(0x38bdf8);
      this.watchRingMat.color.setHex(0xbae6fd);
    }

    // Weapon swap drop & raise
    let swapDropY = 0;
    if (this.swapPhase > 0) {
      this.swapPhase = Math.max(0, this.swapPhase - step);
      const t = this.swapPhase / 0.28;
      if (t <= 0.5 && this.activeWeapon !== this.targetWeapon) {
        this.activeWeapon = this.targetWeapon;
        this.applyWeaponVisibility(this.activeWeapon);
      }
      swapDropY = -Math.sin(t * Math.PI) * 0.22;
    }

    const aimTarget = isAiming && this.activeWeapon !== 'none' ? 1 : 0;
    this.aimBlend += (aimTarget - this.aimBlend) * (1 - Math.exp(-16 * step));
    this.crouchBlend += ((isCrouching ? 1 : 0) - this.crouchBlend) * (1 - Math.exp(-11 * step));
    this.sprintBlend += ((isSprinting && !isAiming ? 1 : 0) - this.sprintBlend) * (1 - Math.exp(-10 * step));

    // Smooth look-sway decay
    const swayDecay = Math.exp(-12 * step);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;

    // Idle breathing + walk/sprint bob
    const breathY = Math.sin(this.breathPhase) * 0.0028 * (1 - this.aimBlend * 0.85);
    const targetBobAmp = Math.min(1, speed / 5.5) * (isSprinting ? 1.35 : isCrouching ? 0.45 : 0.85);
    this.bobAmp += (targetBobAmp - this.bobAmp) * (1 - Math.exp(-10 * step));
    this.bobPhase += step * (isSprinting ? 11.5 : isCrouching ? 5.6 : 7.8) * Math.max(0.25, this.bobAmp);
    const bobScale = 1 - this.aimBlend * 0.9;
    const bx = Math.sin(this.bobPhase * 0.5) * 0.013 * this.bobAmp * bobScale;
    const by = -Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.015 * this.bobAmp * bobScale + breathY;

    // Action timers
    this.biteTimer = Math.max(0, this.biteTimer - step);
    this.fireTimer = Math.max(0, this.fireTimer - step);
    this.pumpTimer = Math.max(0, this.pumpTimer - step);
    this.lureTimer = Math.max(0, this.lureTimer - step);
    this.clackerTimer = Math.max(0, this.clackerTimer - step);
    this.flashTimer = Math.max(0, this.flashTimer - step);

    // Animate ejected brass shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.age += step;
      if (sh.age >= sh.maxAge) {
        this.scene.remove(sh.mesh);
        this.shells.splice(i, 1);
        continue;
      }
      sh.vel.y -= 3.6 * step;
      sh.mesh.position.addScaledVector(sh.vel, step);
      sh.mesh.rotation.x += sh.rotVel.x * step;
      sh.mesh.rotation.y += sh.rotVel.y * step;
      sh.mesh.rotation.z += sh.rotVel.z * step;
    }

    // Muzzle flash light
    const flashOn = this.flashTimer > 0;
    this.flashLight.intensity = flashOn ? (this.activeWeapon === 'shotgun' ? 8 : 5) * (this.flashTimer / 0.065) : 0;

    // Apply shared bob + sway + crouch dip + swap drop to root
    this.root.position.set(bx + this.swayX, by + this.swayY - this.crouchBlend * 0.028 + swapDropY, 0);

    // 1. Articulated Infected Hands + Watch Animation
    if (this.handsRig.visible) {
      const biteP = this.biteTimer > 0 ? 1 - this.biteTimer / this.biteDuration : 0;
      const biteT = this.biteTimer > 0 ? Math.sin(biteP * Math.PI) : 0;
      const slashSweep = this.biteTimer > 0 ? Math.sin(biteP * Math.PI * 1.35) : 0;
      const scanT = this.scanning ? 1 : 0;
      const lureT = this.lureTimer > 0 ? Math.sin((1 - this.lureTimer / 0.34) * Math.PI) : 0;
      const stalkY = -0.14 + this.crouchBlend * 0.025;
      const stalkZ = -0.31 - this.sprintBlend * 0.04;

      // Left hand (with diegetic stealth watch; raises during Scan / Lure!)
      this.leftArmGroup.position.set(
        -0.195 + biteT * 0.13 + scanT * 0.08 + lureT * 0.07,
        stalkY + biteT * 0.07 + scanT * 0.065 + lureT * 0.055,
        stalkZ - biteT * 0.20 - scanT * 0.06 - lureT * 0.14
      );
      this.leftArmGroup.rotation.set(
        0.26 - biteT * 0.34 + scanT * 0.36 - lureT * 0.45,
        -0.26 + biteT * 0.42 + scanT * 0.25,
        0.22 - biteT * 0.32
      );

      // Right hand (predatory diagonal claw slash lunge!)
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
    }

    // 2. Suppressed Tactical Pistol (ADS aligns RMR reflex dot at dead center 0,0!)
    if (this.pistolRig.visible) {
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.14) * Math.PI) : 0;
      const px = THREE.MathUtils.lerp(0.185, 0.0, this.aimBlend);
      const py = THREE.MathUtils.lerp(-0.165, -0.050, this.aimBlend);
      const pz = THREE.MathUtils.lerp(-0.33, -0.25, this.aimBlend);
      this.pistolRig.position.set(px, py + fT * 0.011, pz + fT * 0.038);
      this.pistolRig.rotation.set(
        fT * 0.13 - this.sprintBlend * 0.24,
        THREE.MathUtils.lerp(-0.04, 0, this.aimBlend) + this.sprintBlend * 0.22,
        THREE.MathUtils.lerp(-0.03, 0, this.aimBlend) - this.crouchBlend * 0.04 * (1 - this.aimBlend)
      );
      this.pistolSlide.position.z = fT * 0.034;
      this.pistolLaser.visible = this.aimBlend > 0.35;
      const pfm = this.pistolFlash.material as THREE.MeshBasicMaterial;
      this.pistolFlash.visible = flashOn;
      pfm.opacity = flashOn ? this.flashTimer / 0.065 : 0;
      this.pistolFlash.rotation.z = this.bobPhase * 3.7;
    }

    // 3. Trench Pump Shotgun (heavy recoil + canted pump rack cycle!)
    if (this.shotgunRig.visible) {
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.24) * Math.PI) : 0;
      const pumpProgress = this.pumpTimer > 0 ? 1 - this.pumpTimer / 0.42 : 0;
      const pumpRack = pumpProgress > 0.18 && pumpProgress < 0.9 ? Math.sin(((pumpProgress - 0.18) / 0.72) * Math.PI) : 0;
      const sx = THREE.MathUtils.lerp(0.195, 0.0, this.aimBlend);
      const sy = THREE.MathUtils.lerp(-0.175, -0.044, this.aimBlend);
      const sz = THREE.MathUtils.lerp(-0.27, -0.19, this.aimBlend);
      this.shotgunRig.position.set(sx, sy + fT * 0.022, sz + fT * 0.072);
      this.shotgunRig.rotation.set(
        fT * 0.19 - pumpRack * 0.06 - this.sprintBlend * 0.20,
        THREE.MathUtils.lerp(-0.05, 0, this.aimBlend) + this.sprintBlend * 0.28,
        pumpRack * 0.14 - this.crouchBlend * 0.05 * (1 - this.aimBlend)
      );
      this.shotgunPump.position.z = pumpRack * 0.078;
      const sfm = this.shotgunFlash.material as THREE.MeshBasicMaterial;
      this.shotgunFlash.visible = flashOn;
      sfm.opacity = flashOn ? this.flashTimer / 0.065 : 0;
      this.shotgunFlash.rotation.z = this.bobPhase * 2.9;
    }

    // 4. C4 Clacker raise on detonate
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
