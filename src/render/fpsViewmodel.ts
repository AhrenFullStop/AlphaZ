import * as THREE from 'three';
import type { WeaponId } from '../types';

function makeCanvasFlashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    g.addColorStop(0, 'rgba(255, 250, 220, 1)');
    g.addColorStop(0.28, 'rgba(255, 196, 86, 0.9)');
    g.addColorStop(0.6, 'rgba(255, 110, 24, 0.35)');
    g.addColorStop(1, 'rgba(255, 80, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dedicated First-Person Viewmodel renderer (rendered into a cleared depth buffer pass,
 * inspired by ethanplusai/zombies/src/weapon/viewmodel.js) so hands/weapons NEVER clip walls!
 * - 'none': Infected tactical sleeves + fingerless gloves + scarred pale-green hands with emerald veins
 * - 'pistol': Suppressed Tactical .22 with tritium 3-dot iron sights, slide blowback, and muzzle flash
 * - 'shotgun': Trench Pump Shotgun with perforated heat shield, walnut pump rack, and wide blast flash
 */
export class FpsViewmodel {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly root = new THREE.Group();
  private readonly flashLight: THREE.PointLight;
  private readonly flashTex: THREE.CanvasTexture;

  private readonly handsRig = new THREE.Group();
  private readonly leftArmGroup = new THREE.Group();
  private readonly rightArmGroup = new THREE.Group();

  private readonly pistolRig = new THREE.Group();
  private readonly pistolSlide = new THREE.Group();
  private readonly pistolFlash: THREE.Mesh;

  private readonly shotgunRig = new THREE.Group();
  private readonly shotgunPump = new THREE.Group();
  private readonly shotgunFlash: THREE.Mesh;

  private readonly c4Clacker = new THREE.Group();

  private targetWeapon: WeaponId = 'none';
  private activeWeapon: WeaponId = 'none';
  private swapPhase = 0; // 0 = ready, >0 = dropping/raising

  private visible = true;
  private bobPhase = 0;
  private bobAmp = 0;
  private aimBlend = 0;
  private crouchBlend = 0;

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

  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(54, Math.max(0.2, aspect), 0.01, 4.0);
    this.camera.position.set(0, 0, 0);

    // Subtle cool night rim + soft warm fill + crisp directional key
    const hemi = new THREE.HemisphereLight(0x9bc7ff, 0x334155, 1.6);
    const key = new THREE.DirectionalLight(0xeef4ff, 1.85);
    key.position.set(0.8, 1.2, 1.4);
    const warmRim = new THREE.DirectionalLight(0xffb866, 0.65);
    warmRim.position.set(-1.1, -0.3, -0.6);

    this.flashLight = new THREE.PointLight(0xffaa44, 0, 1.8, 2);
    this.flashLight.position.set(0.12, -0.05, -0.58);

    this.flashTex = makeCanvasFlashTexture();

    this.scene.add(hemi, key, warmRim, this.flashLight, this.root);

    this.pistolFlash = this.createFlashSprite(0.14);
    this.shotgunFlash = this.createFlashSprite(0.28);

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

  private buildForearm(side: -1 | 1): THREE.Group {
    const g = new THREE.Group();
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d38,
      roughness: 0.88,
      metalness: 0.04,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x1e2428,
      roughness: 0.72,
      metalness: 0.15,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x22262b,
      roughness: 0.76,
      metalness: 0.1,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0x768c74,
      roughness: 0.68,
      metalness: 0.02,
      emissive: 0x0c2415,
      emissiveIntensity: 0.35,
    });
    const veinMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.78,
    });

    // Forearm sleeve
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.28, 10), sleeveMat);
    sleeve.rotation.x = Math.PI * 0.5;
    sleeve.position.set(0, 0, 0.14);

    // Wrist cuff strap
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.032, 10), strapMat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.set(0, 0, 0.012);

    // Palm / fingerless glove
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.032, 0.088), gloveMat);
    palm.position.set(0, 0, -0.042);

    // Knuckle guard bar
    const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.018, 0.022), strapMat);
    knuckle.position.set(0, 0.016, -0.074);

    // Glowing emerald partial-immunity veins along wrist/back of hand
    const vein1 = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.095), veinMat);
    vein1.position.set(side * -0.01, 0.02, -0.02);
    vein1.rotation.y = side * 0.12;
    const vein2 = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.003, 0.065), veinMat);
    vein2.position.set(side * 0.012, 0.018, -0.032);
    vein2.rotation.y = side * -0.18;

    g.add(sleeve, cuff, palm, knuckle, vein1, vein2);

    // 4 curved scarred fingers + thumb
    for (let i = 0; i < 4; i++) {
      const fx = (-0.027 + i * 0.018) * (side === 1 ? 1 : -1);
      const fLen = i === 1 || i === 2 ? 0.056 : 0.048;
      const finger = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.013, fLen), skinMat);
      finger.position.set(fx, -0.008, -0.088 - fLen * 0.35);
      finger.rotation.x = 0.42 + (i === 0 ? -0.08 : 0);
      const claw = new THREE.Mesh(
        new THREE.ConeGeometry(0.006, 0.016, 5),
        new THREE.MeshStandardMaterial({ color: 0x1a1f1c, roughness: 0.4 })
      );
      claw.rotation.x = -Math.PI * 0.36;
      claw.position.set(0, -0.002, -fLen * 0.56);
      finger.add(claw);
      g.add(finger);
    }

    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.044), skinMat);
    thumb.position.set(side * -0.044, -0.004, -0.056);
    thumb.rotation.set(0.28, side * 0.52, 0);
    g.add(thumb);

    return g;
  }

  private buildHandsRig(): void {
    this.leftArmGroup.add(this.buildForearm(-1));
    this.rightArmGroup.add(this.buildForearm(1));
    this.handsRig.add(this.leftArmGroup, this.rightArmGroup);
  }

  private buildPistolRig(): void {
    const gunmetal = new THREE.MeshStandardMaterial({
      color: 0x566270,
      roughness: 0.36,
      metalness: 0.52,
    });
    const polymer = new THREE.MeshStandardMaterial({
      color: 0x2d3642,
      roughness: 0.68,
      metalness: 0.14,
    });
    const suppressorMat = new THREE.MeshStandardMaterial({
      color: 0x3b4654,
      roughness: 0.46,
      metalness: 0.48,
    });
    const tritium = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

    const gun = new THREE.Group();

    // Polymer frame + rail + grip + trigger guard
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.19), polymer);
    frame.position.set(0, -0.008, -0.055);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.105, 0.044), polymer);
    grip.position.set(0, -0.062, 0.02);
    grip.rotation.x = 0.24;
    const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.052), polymer);
    guardBottom.position.set(0, -0.044, -0.032);
    const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.009), polymer);
    guardFront.position.set(0, -0.03, -0.056);

    // Brushed steel slide (blowback animated)
    const slideBody = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.029, 0.185), gunmetal);
    slideBody.position.set(0, 0.015, -0.05);
    const sightRib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.176), gunmetal);
    sightRib.position.set(0, 0.031, -0.052);
    // Glowing green tritium 3-dot sights
    const dotRearL = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 6), tritium);
    dotRearL.position.set(-0.007, 0.037, 0.032);
    const dotRearR = dotRearL.clone();
    dotRearR.position.x = 0.007;
    const dotFront = new THREE.Mesh(new THREE.SphereGeometry(0.003, 6, 6), tritium);
    dotFront.position.set(0, 0.037, -0.132);
    const rearSight = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.008, 0.012), gunmetal);
    rearSight.position.set(0, 0.036, 0.034);
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.009, 0.012), gunmetal);
    frontSight.position.set(0, 0.036, -0.134);
    this.pistolSlide.add(slideBody, sightRib, rearSight, frontSight, dotRearL, dotRearR, dotFront);

    // Matte black cylindrical suppressor
    const suppressor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.165, 14),
      suppressorMat
    );
    suppressor.rotation.x = Math.PI * 0.5;
    suppressor.position.set(0, 0.012, -0.225);
    const supRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.012, 14),
      gunmetal
    );
    supRing.rotation.x = Math.PI * 0.5;
    supRing.position.set(0, 0.012, -0.148);

    this.pistolFlash.position.set(0, 0.012, -0.325);

    // Right grip hand + left support forearm
    const rHand = this.buildForearm(1);
    rHand.scale.setScalar(0.88);
    rHand.position.set(0.014, -0.072, 0.135);
    rHand.rotation.set(0.24, 0.04, 0);

    const lHand = this.buildForearm(-1);
    lHand.scale.setScalar(0.84);
    lHand.position.set(-0.072, -0.088, 0.068);
    lHand.rotation.set(0.28, -0.38, 0.15);

    gun.add(frame, grip, guardBottom, guardFront, this.pistolSlide, suppressor, supRing, this.pistolFlash, rHand, lHand);
    this.pistolRig.add(gun);
  }

  private buildShotgunRig(): void {
    const gunmetal = new THREE.MeshStandardMaterial({
      color: 0x2c343e,
      roughness: 0.36,
      metalness: 0.86,
    });
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x3b444f,
      roughness: 0.44,
      metalness: 0.78,
    });
    const walnut = new THREE.MeshStandardMaterial({
      color: 0x5c3621,
      roughness: 0.68,
      metalness: 0.05,
    });
    const bead = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

    const gun = new THREE.Group();

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.19), gunmetal);
    receiver.position.set(0, 0, 0.02);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.095, 0.24), walnut);
    stock.position.set(0, -0.036, 0.21);
    stock.rotation.x = 0.18;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.46, 12), gunmetal);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.017, -0.29);

    // Heat shield sleeves over barrel
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.021, 0.34, 10, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
      shieldMat
    );
    shield.rotation.x = Math.PI * 0.5;
    shield.position.set(0, 0.018, -0.26);

    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.41, 10), gunmetal);
    magTube.rotation.x = Math.PI * 0.5;
    magTube.position.set(0, -0.016, -0.265);

    const frontBead = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 6), bead);
    frontBead.position.set(0, 0.035, -0.505);

    // Animated walnut pump forend + left support hand
    const pumpWood = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.135, 10), walnut);
    pumpWood.rotation.x = Math.PI * 0.5;
    pumpWood.position.set(0, -0.02, -0.24);
    const lHand = this.buildForearm(-1);
    lHand.scale.setScalar(0.84);
    lHand.position.set(-0.048, -0.075, -0.145);
    lHand.rotation.set(0.32, -0.28, 0.22);
    this.shotgunPump.add(pumpWood, lHand);

    const rHand = this.buildForearm(1);
    rHand.scale.setScalar(0.88);
    rHand.position.set(0.032, -0.068, 0.19);
    rHand.rotation.set(0.22, 0.08, 0);

    this.shotgunFlash.position.set(0, 0.017, -0.56);

    gun.add(receiver, stock, barrel, shield, magTube, frontBead, this.shotgunPump, rHand, this.shotgunFlash);
    this.shotgunRig.add(gun);
  }

  private buildC4Clacker(): void {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.11, 0.032),
      new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.65, metalness: 0.45 })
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
        emissiveIntensity: 0.75,
        roughness: 0.35,
      })
    );
    btn.position.set(0, 0.022, 0.018);
    this.c4Clacker.add(body, antenna, btn);
    this.c4Clacker.visible = false;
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

  public setScanning(scanning: boolean): void {
    this.scanning = scanning;
  }

  public triggerBite(): void {
    this.biteTimer = this.biteDuration;
  }

  public triggerFire(): void {
    this.fireTimer = this.activeWeapon === 'shotgun' ? 0.24 : 0.14;
    this.flashTimer = 0.065;
    if (this.activeWeapon === 'shotgun') {
      this.pumpTimer = 0.42;
    }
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
    this.aimBlend += (aimTarget - this.aimBlend) * (1 - Math.exp(-15 * step));
    this.crouchBlend += ((isCrouching ? 1 : 0) - this.crouchBlend) * (1 - Math.exp(-11 * step));

    // Smooth look-sway decay
    const swayDecay = Math.exp(-12 * step);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;

    // Walk/sprint sway
    const targetBobAmp = Math.min(1, speed / 5.5) * (isSprinting ? 1.35 : isCrouching ? 0.45 : 0.85);
    this.bobAmp += (targetBobAmp - this.bobAmp) * (1 - Math.exp(-10 * step));
    this.bobPhase += step * (isSprinting ? 11.5 : isCrouching ? 5.6 : 7.8) * Math.max(0.25, this.bobAmp);
    const bobScale = 1 - this.aimBlend * 0.86;
    const bx = Math.sin(this.bobPhase * 0.5) * 0.014 * this.bobAmp * bobScale;
    const by = -Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.016 * this.bobAmp * bobScale;

    // Action timers
    this.biteTimer = Math.max(0, this.biteTimer - step);
    this.fireTimer = Math.max(0, this.fireTimer - step);
    this.pumpTimer = Math.max(0, this.pumpTimer - step);
    this.lureTimer = Math.max(0, this.lureTimer - step);
    this.clackerTimer = Math.max(0, this.clackerTimer - step);
    this.flashTimer = Math.max(0, this.flashTimer - step);

    // Muzzle flash light & sprite
    const flashOn = this.flashTimer > 0;
    this.flashLight.intensity = flashOn ? (this.activeWeapon === 'shotgun' ? 8 : 5) * (this.flashTimer / 0.065) : 0;

    // Apply shared bob + sway + crouch dip + swap drop to root
    this.root.position.set(bx + this.swayX, by + this.swayY - this.crouchBlend * 0.032 + swapDropY, 0);

    // 1. Infected Hands Animation
    if (this.handsRig.visible) {
      const biteT = this.biteTimer > 0 ? Math.sin((1 - this.biteTimer / this.biteDuration) * Math.PI) : 0;
      const scanT = this.scanning ? 1 : 0;
      const lureT = this.lureTimer > 0 ? Math.sin((1 - this.lureTimer / 0.34) * Math.PI) : 0;
      const stalkY = -0.145 + this.crouchBlend * 0.032;
      const stalkZ = -0.32 - (isSprinting ? 0.04 : 0);

      // Left hand (also raises for Scan / Lure!)
      this.leftArmGroup.position.set(
        -0.20 + biteT * 0.12 + scanT * 0.07 + lureT * 0.06,
        stalkY + biteT * 0.08 + scanT * 0.07 + lureT * 0.055,
        stalkZ - biteT * 0.22 - scanT * 0.08 - lureT * 0.14
      );
      this.leftArmGroup.rotation.set(
        0.28 - biteT * 0.36 + scanT * 0.34 - lureT * 0.45,
        -0.28 + biteT * 0.38 + scanT * 0.22,
        0.2 - biteT * 0.28
      );

      // Right hand (heavy forward claw lunge!)
      this.rightArmGroup.position.set(
        0.21 - biteT * 0.14,
        stalkY + biteT * 0.095,
        stalkZ - biteT * 0.25
      );
      this.rightArmGroup.rotation.set(
        0.25 - biteT * 0.38,
        0.3 - biteT * 0.42,
        -0.18 + biteT * 0.32
      );
    }

    // 2. Suppressed Pistol Animation (ADS aligns tritium sights dead center!)
    if (this.pistolRig.visible) {
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.14) * Math.PI) : 0;
      const px = THREE.MathUtils.lerp(0.19, 0.0, this.aimBlend);
      const py = THREE.MathUtils.lerp(-0.175, -0.052, this.aimBlend);
      const pz = THREE.MathUtils.lerp(-0.34, -0.255, this.aimBlend);
      this.pistolRig.position.set(px, py + fT * 0.012, pz + fT * 0.042);
      this.pistolRig.rotation.set(
        fT * 0.14 - (isSprinting ? 0.22 * (1 - this.aimBlend) : 0),
        THREE.MathUtils.lerp(-0.04, 0, this.aimBlend),
        THREE.MathUtils.lerp(-0.02, 0, this.aimBlend)
      );
      this.pistolSlide.position.z = fT * 0.036;
      const pfm = this.pistolFlash.material as THREE.MeshBasicMaterial;
      this.pistolFlash.visible = flashOn;
      pfm.opacity = flashOn ? this.flashTimer / 0.065 : 0;
      this.pistolFlash.rotation.z = this.bobPhase * 3.7;
    }

    // 3. Trench Shotgun Animation (heavy recoil + pump rack cycle!)
    if (this.shotgunRig.visible) {
      const fT = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.24) * Math.PI) : 0;
      const pumpProgress = this.pumpTimer > 0 ? 1 - this.pumpTimer / 0.42 : 0;
      const pumpRack = pumpProgress > 0.2 && pumpProgress < 0.9 ? Math.sin(((pumpProgress - 0.2) / 0.7) * Math.PI) : 0;
      const sx = THREE.MathUtils.lerp(0.20, 0.0, this.aimBlend);
      const sy = THREE.MathUtils.lerp(-0.185, -0.065, this.aimBlend);
      const sz = THREE.MathUtils.lerp(-0.28, -0.20, this.aimBlend);
      this.shotgunRig.position.set(sx, sy + fT * 0.022, sz + fT * 0.075);
      this.shotgunRig.rotation.set(
        fT * 0.19 - pumpRack * 0.06 - (isSprinting ? 0.18 * (1 - this.aimBlend) : 0),
        THREE.MathUtils.lerp(-0.05, 0, this.aimBlend),
        pumpRack * 0.08
      );
      this.shotgunPump.position.z = pumpRack * 0.072;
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
    this.flashTex.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
  }
}
