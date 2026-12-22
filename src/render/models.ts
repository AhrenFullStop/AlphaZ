import * as THREE from 'three';
import type { HumanArchetype, ObstacleDef, WeaponId, ZombieClass } from '../types';
import {
  createChainlinkTexture,
  createConcreteTexture,
  createWoodPlankTexture,
} from './textures';

export type RigAnimState = 'idle' | 'crouch' | 'move' | 'attack' | 'injured' | 'dead';

export interface AnimatedRig {
  group: THREE.Group;
  update(dt: number, speed: number, state: RigAnimState, time: number): void;
  setWeapon?(weapon: WeaponId): void;
  setFlashlightColor?(hex: number, intensity?: number): void;
  flashlightOrigin?: THREE.Object3D;
  setHighlighted?(colorHex: number | null): void;
}

export interface ObstacleMeshHandle {
  group: THREE.Group;
  setHighlighted(colorHex: number | null): void;
  setGateOpen?(open: boolean): void;
  setGeneratorActive?(active: boolean): void;
  setDestroyed?(): void;
  spotlightPivot?: THREE.Object3D;
}

function makeStdMat(
  color: number,
  roughness = 0.78,
  metalness = 0.08,
  extra?: Partial<THREE.MeshStandardMaterialParameters>
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...extra,
  });
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function attachHighlightHelper(group: THREE.Group): (colorHex: number | null) => void {
  let outlineGroup: THREE.Group | null = null;
  let currentColor: number | null = null;

  return (colorHex: number | null) => {
    if (colorHex === currentColor) return;
    currentColor = colorHex;

    if (outlineGroup) {
      group.remove(outlineGroup);
      outlineGroup.traverse((c) => {
        if (c instanceof THREE.LineSegments) {
          c.geometry.dispose();
          if (c.material instanceof THREE.Material) c.material.dispose();
        }
      });
      outlineGroup = null;
    }

    if (colorHex === null) return;

    const hl = new THREE.Group();
    hl.name = '__highlight_outline__';
    const lineMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      depthTest: true,
    });

    group.updateMatrixWorld(true);
    const invRoot = group.matrixWorld.clone().invert();

    group.traverse((child) => {
      if (
        child instanceof THREE.Mesh &&
        child.visible &&
        child.name !== '__no_outline__' &&
        child.geometry
      ) {
        const edges = new THREE.EdgesGeometry(child.geometry, 28);
        const segs = new THREE.LineSegments(edges, lineMat);
        const relMatrix = invRoot.clone().multiply(child.matrixWorld);
        segs.applyMatrix4(relMatrix);
        segs.scale.multiplyScalar(1.015);
        hl.add(segs);
      }
    });

    group.add(hl);
    outlineGroup = hl;
  };
}

function buildWeaponMeshes(): {
  pistolGroup: THREE.Group;
  shotgunGroup: THREE.Group;
} {
  const gunMetal = makeStdMat(0x1f242c, 0.36, 0.72);
  const darkGrip = makeStdMat(0x13161b, 0.85, 0.15);
  const woodStock = makeStdMat(0x5a3b24, 0.72, 0.05);

  // Suppressed Pistol
  const pistolGroup = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.24), gunMetal);
  pSlide.position.set(0, 0.04, 0.12);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.07), darkGrip);
  pGrip.position.set(0, -0.04, 0.02);
  pGrip.rotation.x = -0.22;
  const pSuppressor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.22, 8),
    makeStdMat(0x15191f, 0.45, 0.65)
  );
  pSuppressor.rotation.x = Math.PI / 2;
  pSuppressor.position.set(0, 0.045, 0.33);
  pistolGroup.add(pSlide, pGrip, pSuppressor);
  pistolGroup.visible = false;

  // Trench / Scavenged Shotgun
  const shotgunGroup = new THREE.Group();
  const sStock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.28), woodStock);
  sStock.position.set(0, 0.0, -0.1);
  sStock.rotation.x = 0.08;
  const sReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.24), gunMetal);
  sReceiver.position.set(0, 0.03, 0.12);
  const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.56, 8), gunMetal);
  sBarrel.rotation.x = Math.PI / 2;
  sBarrel.position.set(0, 0.055, 0.46);
  const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 8), gunMetal);
  sTube.rotation.x = Math.PI / 2;
  sTube.position.set(0, 0.015, 0.42);
  const sPump = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.075, 0.22), woodStock);
  sPump.position.set(0, 0.015, 0.44);
  shotgunGroup.add(sStock, sReceiver, sBarrel, sTube, sPump);
  shotgunGroup.visible = false;

  return { pistolGroup, shotgunGroup };
}

/**
 * Alpha Z — Upright intelligent zombie protagonist in weathered dark olive hooded parka,
 * small backpack, cargo pants, and two signature glowing pale-emerald eyes (#4ade80).
 */
export function createAlphaZMesh(): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const parkaMat = makeStdMat(0x465136, 0.82, 0.04);
  const parkaTrimMat = makeStdMat(0x363e29, 0.86, 0.05);
  const pantsMat = makeStdMat(0x2d3328, 0.88, 0.04);
  const bootMat = makeStdMat(0x3b2c20, 0.82, 0.08);
  const packMat = makeStdMat(0x554731, 0.86, 0.05);
  const skinMat = makeStdMat(0x7c8d7d, 0.72, 0.04);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x4ade80,
    emissiveIntensity: 2.6,
    roughness: 0.2,
  });

  // Pelvis / Torso
  const torso = new THREE.Group();
  torso.position.y = 0.96;
  root.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.28), parkaMat);
  chest.position.y = 0.22;
  torso.add(chest);

  // Lower parka coat tails
  const coatSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.30), parkaTrimMat);
  coatSkirt.position.y = -0.09;
  torso.add(coatSkirt);

  // Parka collar & raised hood shell
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.28), parkaTrimMat);
  collar.position.set(0, 0.50, -0.02);
  torso.add(collar);

  // Tactical satchel/backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), packMat);
  pack.position.set(0, 0.24, -0.21);
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.1, 0.17), parkaTrimMat);
  packFlap.position.set(0, 0.39, -0.21);
  torso.add(pack, packFlap);

  // Head + Hood + Glowing Pale-Emerald Eyes
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.02);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.27, 0.24), skinMat);
  skull.position.y = 0.14;
  head.add(skull);

  // Hood framing the sides, top, and back of head
  const hoodBack = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.32, 0.22), parkaMat);
  hoodBack.position.set(0, 0.15, -0.05);
  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.30), parkaMat);
  hoodTop.position.set(0, 0.29, 0.01);
  const hoodLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.28), parkaTrimMat);
  hoodLeft.position.set(0.145, 0.15, 0.0);
  const hoodRight = hoodLeft.clone();
  hoodRight.position.x = -0.145;
  head.add(hoodBack, hoodTop, hoodLeft, hoodRight);

  // Signature pale-emerald glowing eyes (#4ade80)
  const eyeGeo = new THREE.SphereGeometry(0.025, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(0.055, 0.165, 0.122);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(-0.055, 0.165, 0.122);
  head.add(leftEye, rightEye);

  // Articulated Arms
  const makeArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.29, 0.44, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.15), parkaMat);
    upper.position.y = -0.15;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.13), parkaTrimMat);
    cuff.position.y = -0.40;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.09), skinMat);
    hand.position.y = -0.56;
    pivot.add(upper, cuff, hand);
    return pivot;
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  torso.add(leftArm, rightArm);

  // Weapon mount on right hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.56, 0.05);
  weaponMount.rotation.x = Math.PI * 0.5;
  rightArm.add(weaponMount);
  const { pistolGroup, shotgunGroup } = buildWeaponMeshes();
  weaponMount.add(pistolGroup, shotgunGroup);

  // Articulated Legs
  const makeLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.125, 0.90, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.44, 0.18), pantsMat);
    thigh.position.y = -0.22;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.16), pantsMat);
    shin.position.y = -0.58;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.24), bootMat);
    boot.position.set(0, -0.82, 0.04);
    pivot.add(thigh, shin, boot);
    return pivot;
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);
  root.add(leftLeg, rightLeg);

  enableShadows(group);

  let equippedWeapon: WeaponId = 'none';
  let walkPhase = 0;
  let crouchBlend = 0;
  let attackBlend = 0;
  const setHighlighted = attachHighlightHelper(group);

  return {
    group,
    setWeapon(weapon: WeaponId) {
      equippedWeapon = weapon;
      pistolGroup.visible = weapon === 'pistol';
      shotgunGroup.visible = weapon === 'shotgun';
    },
    setHighlighted,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const targetCrouch = state === 'crouch' ? 1 : 0;
      crouchBlend += (targetCrouch - crouchBlend) * Math.min(1, dt * 11);

      const targetAttack = state === 'attack' ? 1 : 0;
      attackBlend += (targetAttack - attackBlend) * Math.min(1, dt * 14);

      if (state === 'dead') {
        root.position.y += (0.16 - root.position.y) * Math.min(1, dt * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, dt * 8);
        torso.rotation.x = 0;
        leftArm.rotation.x = -0.3;
        rightArm.rotation.x = -0.6;
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, dt * 10);

      const moving = speed > 0.15;
      if (moving) {
        walkPhase += dt * (4.5 + speed * 2.1);
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const bob = moving ? Math.abs(Math.cos(walkPhase)) * 0.06 : Math.sin(time * 2.4) * 0.015;

      // Crouch drops root cleanly and leans torso forward
      root.position.y = -0.36 * crouchBlend + bob;
      torso.rotation.x = 0.42 * crouchBlend + (moving ? 0.14 : 0.04) + 0.35 * attackBlend;
      torso.rotation.z = moving ? Math.sin(walkPhase) * 0.04 : 0;

      // Head stays level and scans slightly
      head.rotation.x = -torso.rotation.x * 0.72 + Math.sin(time * 1.9) * 0.04;
      head.rotation.y = state === 'idle' ? Math.sin(time * 1.3) * 0.18 : 0;

      // Legs
      const legAmp = crouchBlend > 0.5 ? 0.55 : 0.78;
      leftLeg.rotation.x = swing * legAmp - 0.35 * crouchBlend;
      rightLeg.rotation.x = -swing * legAmp - 0.35 * crouchBlend;

      // Arms (weapon aim vs lunge bite vs stealth jog)
      if (equippedWeapon !== 'none') {
        const aimRaise = -1.35 - attackBlend * 0.18;
        rightArm.rotation.x = aimRaise;
        rightArm.rotation.y = equippedWeapon === 'shotgun' ? 0.25 : 0.06;
        leftArm.rotation.x = equippedWeapon === 'shotgun' ? -1.18 : -0.35 + swing * 0.35;
        leftArm.rotation.y = equippedWeapon === 'shotgun' ? -0.45 : 0;
      } else {
        const lunge = Math.sin(time * 14) * 0.35 * attackBlend;
        leftArm.rotation.x = -swing * 0.65 - 0.25 * crouchBlend - 1.25 * attackBlend + lunge;
        rightArm.rotation.x = swing * 0.65 - 0.25 * crouchBlend - 1.25 * attackBlend - lunge;
        leftArm.rotation.y = 0;
        rightArm.rotation.y = 0;
      }

      // Subtle emerald eye pulse
      eyeMat.emissiveIntensity = 2.3 + Math.sin(time * 3.2) * 0.35;
    },
  };
}

/**
 * 5 Distinct Horde Zombie Classes matching VISUAL_BIBLE.md & 03_zombie_class_lineup.jpg.
 * CRITICAL: 'crawler' has ZERO legs — torn coveralls ending near y ~ 0.25, dragging swiftly on arms!
 */
export function createZombieMesh(zClass: ZombieClass): AnimatedRig {
  if (zClass === 'crawler') {
    return createLeglessCrawlerMesh();
  }

  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const scale =
    zClass === 'brute' ? 1.32 : zClass === 'screamer' ? 1.08 : zClass === 'runner' ? 0.94 : 0.98;
  const widthScale = zClass === 'brute' ? 1.24 : zClass === 'screamer' ? 0.84 : zClass === 'runner' ? 0.9 : 1.0;

  const skinColor =
    zClass === 'screamer' ? 0x8e839e : zClass === 'brute' ? 0x8d9584 : 0x7e8a7a;
  const skinMat = makeStdMat(skinColor, 0.78, 0.03);

  const eyeColor =
    zClass === 'screamer'
      ? 0xc084fc
      : zClass === 'brute'
      ? 0xf97316
      : zClass === 'runner'
      ? 0xfacc15
      : 0x4ade80;
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  // Class-specific outfit materials
  const torsoColor =
    zClass === 'shambler'
      ? 0x7c654d // beige/brown torn sweater
      : zClass === 'runner'
      ? 0x3b2c3b // dark track jacket
      : zClass === 'brute'
      ? 0x8f9686 // exposed muscular chest under orange hi-vis vest
      : 0x262c3a; // screamer dark security windbreaker

  const pantsColor =
    zClass === 'shambler'
      ? 0x374c66 // worn blue jeans
      : zClass === 'runner'
      ? 0x2c323b // athletic shorts
      : zClass === 'brute'
      ? 0x313c47 // heavy work pants
      : 0x222631; // gaunt dark trousers

  const torsoMat = makeStdMat(torsoColor, 0.85, 0.04);
  const pantsMat = makeStdMat(pantsColor, 0.88, 0.04);
  const shoeMat = makeStdMat(zClass === 'brute' ? 0x4d3623 : 0x2a2724, 0.85, 0.06);

  const torso = new THREE.Group();
  torso.position.y = 0.94 * scale;
  root.add(torso);

  const chestW = 0.44 * widthScale;
  const chestH = 0.54 * scale;
  const chestD = (zClass === 'brute' ? 0.36 : 0.25) * widthScale;

  const chest = new THREE.Mesh(new THREE.BoxGeometry(chestW, chestH, chestD), torsoMat);
  chest.position.y = chestH * 0.42;
  torso.add(chest);

  // Class-defining signature silhouette details
  let screamerThroatMat: THREE.MeshStandardMaterial | null = null;
  let screamerJaw: THREE.Mesh | null = null;

  if (zClass === 'brute') {
    // Bright orange hi-vis construction vest (#f97316) with reflective silver stripes
    const vestMat = makeStdMat(0xf97316, 0.58, 0.08, {
      emissive: 0x5c2404,
      emissiveIntensity: 0.35,
    });
    const stripeMat = makeStdMat(0xe2e8f0, 0.3, 0.45, {
      emissive: 0x94a3b8,
      emissiveIntensity: 0.35,
    });
    const vestL = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 0.36, chestH * 0.96, chestD + 0.04),
      vestMat
    );
    vestL.position.set(chestW * 0.34, chestH * 0.42, 0);
    const vestR = vestL.clone();
    vestR.position.x = -chestW * 0.34;
    const vestBack = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 1.04, chestH * 0.94, 0.08),
      vestMat
    );
    vestBack.position.set(0, chestH * 0.42, -chestD * 0.5);
    const stripe1 = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 1.08, 0.08, chestD + 0.055),
      stripeMat
    );
    stripe1.position.set(0, chestH * 0.24, 0);
    const stripe2 = stripe1.clone();
    stripe2.position.y = chestH * 0.54;
    torso.add(vestL, vestR, vestBack, stripe1, stripe2);
  } else if (zClass === 'runner') {
    // Track jacket racing stripes (#facc15 yellow + white)
    const stripeMat = makeStdMat(0xfacc15, 0.55, 0.05);
    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, chestH * 0.9, chestD + 0.02), stripeMat);
    stripeL.position.set(chestW * 0.46, chestH * 0.42, 0);
    const stripeR = stripeL.clone();
    stripeR.position.x = -chestW * 0.46;
    torso.add(stripeL, stripeR);
  } else if (zClass === 'screamer') {
    // Security windbreaker reflective bands + eerie glowing violet throat (#c084fc)
    const bandMat = makeStdMat(0xcbd5e1, 0.4, 0.3);
    const band = new THREE.Mesh(new THREE.BoxGeometry(chestW + 0.03, 0.07, chestD + 0.03), bandMat);
    band.position.y = chestH * 0.48;
    torso.add(band);

    screamerThroatMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0xc084fc,
      emissiveIntensity: 1.9,
      roughness: 0.3,
    });
    const throat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.095, 0.24, 8),
      screamerThroatMat
    );
    throat.position.set(0, chestH * 0.95, 0.04);
    torso.add(throat);

    // Exposed glowing ribcage seam inside open windbreaker
    const sternumGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, chestH * 0.65, 0.06),
      screamerThroatMat
    );
    sternumGlow.position.set(0, chestH * 0.52, chestD * 0.49);
    torso.add(sternumGlow);
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, chestH + (zClass === 'screamer' ? 0.1 : 0.02), 0.03);
  torso.add(head);

  const headSize = zClass === 'brute' ? 0.30 : zClass === 'screamer' ? 0.23 : 0.24;
  const skull = new THREE.Mesh(
    new THREE.BoxGeometry(headSize, headSize * 1.12, headSize),
    skinMat
  );
  skull.position.y = headSize * 0.55;
  head.add(skull);

  if (zClass === 'shambler' || zClass === 'runner') {
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(headSize + 0.02, 0.08, headSize + 0.02),
      makeStdMat(0x3a2d24, 0.9, 0.02)
    );
    hair.position.y = headSize * 1.1;
    head.add(hair);
  }

  if (zClass === 'screamer' && screamerThroatMat) {
    // Wide-open shrieking jaw with violet interior glow
    screamerJaw = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.12, 0.14),
      screamerThroatMat
    );
    screamerJaw.position.set(0, 0.03, 0.08);
    head.add(screamerJaw);
  }

  const eyeGeo = new THREE.SphereGeometry(zClass === 'brute' ? 0.028 : 0.022, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(headSize * 0.23, headSize * 0.64, headSize * 0.51);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-headSize * 0.23, headSize * 0.64, headSize * 0.51);
  head.add(eyeL, eyeR);

  // Arms
  const armW = zClass === 'brute' ? 0.24 : zClass === 'screamer' ? 0.10 : 0.13;
  const armLen = (zClass === 'screamer' ? 0.72 : zClass === 'brute' ? 0.74 : 0.58) * scale;
  const armMat = zClass === 'brute' ? skinMat : torsoMat;

  const makeArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (chestW * 0.5 + armW * 0.45), chestH * 0.84, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(armW, armLen * 0.55, armW), armMat);
    upper.position.y = -armLen * 0.26;
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(armW * 0.88, armLen * 0.48, armW * 0.88),
      zClass === 'shambler' ? torsoMat : skinMat
    );
    lower.position.y = -armLen * 0.72;
    pivot.add(upper, lower);
    return pivot;
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  torso.add(leftArm, rightArm);

  // Legs
  const legW = zClass === 'brute' ? 0.22 : zClass === 'screamer' ? 0.12 : 0.15;
  const legH = 0.90 * scale;

  const makeLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (chestW * 0.28), legH, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(legW, legH * 0.52, legW * 1.05), pantsMat);
    thigh.position.y = -legH * 0.25;
    const shin = new THREE.Mesh(
      new THREE.BoxGeometry(legW * 0.88, legH * 0.42, legW * 0.92),
      zClass === 'runner' ? skinMat : pantsMat
    );
    shin.position.y = -legH * 0.68;
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(legW * 0.96, 0.12, legW * 1.5),
      zClass === 'screamer' ? skinMat : shoeMat
    );
    foot.position.set(0, -legH + 0.06, 0.04);
    pivot.add(thigh, shin, foot);
    return pivot;
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);
  root.add(leftLeg, rightLeg);

  enableShadows(group);

  let walkPhase = Math.random() * Math.PI * 2;
  const setHighlighted = attachHighlightHelper(group);

  return {
    group,
    setHighlighted,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      if (state === 'dead') {
        root.position.y += (0.14 - root.position.y) * Math.min(1, dt * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, dt * 8);
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, dt * 8);

      const moving = speed > 0.1;
      const rate =
        zClass === 'runner' ? 11.5 : zClass === 'brute' ? 5.2 : zClass === 'screamer' ? 7.0 : 5.6;
      if (moving) {
        walkPhase += dt * (rate + speed * 1.4);
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const bob = moving ? Math.abs(Math.cos(walkPhase)) * (zClass === 'brute' ? 0.08 : 0.05) : 0;
      root.position.y = bob;

      if (zClass === 'shambler') {
        // Slouched asymmetric shuffle
        torso.rotation.x = 0.24 + (moving ? 0.08 : 0);
        torso.rotation.z = 0.14 + Math.sin(walkPhase * 0.5 + time * 1.5) * 0.07;
        head.rotation.z = -0.26 + Math.sin(time * 2.1) * 0.08;
        leftLeg.rotation.x = swing * 0.55;
        rightLeg.rotation.x = -swing * 0.42;
        leftArm.rotation.x = -0.95 + Math.sin(time * 2.8) * 0.14;
        rightArm.rotation.x = -0.55 - swing * 0.25;
        if (state === 'attack') {
          const swipe = Math.sin(time * 13) * 0.65;
          leftArm.rotation.x = -1.55 + swipe;
          rightArm.rotation.x = -1.55 - swipe;
        }
      } else if (zClass === 'runner') {
        // Aggressive forward-hunched sprint
        torso.rotation.x = moving ? 0.58 : 0.34;
        torso.rotation.z = swing * 0.09;
        head.rotation.x = -0.35;
        leftLeg.rotation.x = swing * 1.05;
        rightLeg.rotation.x = -swing * 1.05;
        leftArm.rotation.x = -swing * 0.95 - 0.35;
        rightArm.rotation.x = swing * 0.95 - 0.35;
        if (state === 'attack') {
          leftArm.rotation.x = -1.8 + Math.sin(time * 18) * 0.5;
          rightArm.rotation.x = -1.8 - Math.sin(time * 18) * 0.5;
        }
      } else if (zClass === 'brute') {
        // Heavy lumbering hulk + double-arm ground/wall smash
        torso.rotation.x = 0.18 + (state === 'attack' ? Math.sin(time * 9) * 0.35 : 0);
        torso.rotation.z = swing * 0.08;
        head.rotation.x = -0.1;
        leftLeg.rotation.x = swing * 0.58;
        rightLeg.rotation.x = -swing * 0.58;
        if (state === 'attack') {
          const smash = Math.sin(time * 9);
          leftArm.rotation.x = -2.1 + smash * 1.05;
          rightArm.rotation.x = -2.1 + smash * 1.05;
        } else {
          leftArm.rotation.x = -swing * 0.55 - 0.18;
          rightArm.rotation.x = swing * 0.55 - 0.18;
        }
      } else {
        // Screamer: gaunt jittery sway + head-back glowing violet shriek
        const shrieking = state === 'attack';
        torso.rotation.x = shrieking ? -0.22 : 0.14;
        torso.rotation.z = Math.sin(time * (shrieking ? 22 : 3.2)) * (shrieking ? 0.07 : 0.04);
        head.rotation.x = shrieking ? -0.58 : 0.05 + Math.sin(time * 4.5) * 0.08;
        leftLeg.rotation.x = swing * 0.68;
        rightLeg.rotation.x = -swing * 0.68;
        leftArm.rotation.x = shrieking ? -0.6 : -0.45 - swing * 0.35;
        rightArm.rotation.x = shrieking ? -0.6 : -0.45 + swing * 0.35;
        leftArm.rotation.z = shrieking ? 0.55 : 0.12;
        rightArm.rotation.z = shrieking ? -0.55 : -0.12;
        if (screamerThroatMat) {
          screamerThroatMat.emissiveIntensity = shrieking
            ? 3.8 + Math.sin(time * 26) * 1.1
            : 1.5 + Math.sin(time * 4.2) * 0.45;
        }
        if (screamerJaw) {
          screamerJaw.scale.y = shrieking ? 1.55 : 1.0 + Math.sin(time * 5) * 0.12;
        }
      }
    },
  };
}

/**
 * CRITICAL: Legless Crawler — NO LEGS AT ALL!
 * Infected human who lost their legs to explosions/raid trauma: dark maintenance coveralls
 * ending in a torn ragged waist/pelvis near ground height (y ~ 0.25), dragging swiftly forward
 * using alternating reaching arm-pull animations. Visibly slips under fences & vents.
 */
function createLeglessCrawlerMesh(): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.position.y = 0.25;
  group.add(root);

  const coverallMat = makeStdMat(0x283548, 0.85, 0.06);
  const tornEdgeMat = makeStdMat(0x1b222e, 0.92, 0.02);
  const skinMat = makeStdMat(0x7c8b7e, 0.74, 0.03);
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.35,
    roughness: 0.3,
  });

  // Prone upper body angled close to the asphalt (total height ~ 0.52m)
  const torso = new THREE.Group();
  torso.rotation.x = 1.18; // nearly horizontal, chest slightly lifted
  root.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.23), coverallMat);
  chest.position.y = 0.16;
  torso.add(chest);

  // Subtle cyan collar/reflective maintenance stripe for instant tactical readability
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.245), accentMat);
  stripe.position.y = 0.28;
  torso.add(stripe);

  // Torn ragged waist/pelvis ending abruptly with cloth tatters — ZERO LEGS
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.20), tornEdgeMat);
  pelvis.position.y = -0.14;
  torso.add(pelvis);

  // Ragged frayed coverall strips trailing behind waist
  const tatterGeo = new THREE.BoxGeometry(0.08, 0.16, 0.04);
  for (let i = -1; i <= 1; i++) {
    const tatter = new THREE.Mesh(tatterGeo, coverallMat);
    tatter.position.set(i * 0.11, -0.25, (i === 0 ? -0.04 : 0.04));
    tatter.rotation.z = i * 0.18;
    tatter.rotation.x = 0.25;
    torso.add(tatter);
  }

  // Head tilted forward looking ahead along +Z
  const head = new THREE.Group();
  head.position.set(0, 0.44, 0.04);
  head.rotation.x = -0.88; // looks forward toward target
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.25, 0.23), skinMat);
  skull.position.y = 0.11;
  head.add(skull);

  const eyeGeo = new THREE.SphereGeometry(0.023, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, accentMat);
  eyeL.position.set(0.055, 0.13, 0.118);
  const eyeR = new THREE.Mesh(eyeGeo, accentMat);
  eyeR.position.set(-0.055, 0.13, 0.118);
  head.add(eyeL, eyeR);

  // Strong articulated reaching arms for dragging swiftly forward
  const makePullArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.27, 0.34, 0.02);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.13), coverallMat);
    upper.position.y = -0.16;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.30, 0.11), skinMat);
    forearm.position.set(0, -0.44, 0.04);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.14), skinMat);
    hand.position.set(0, -0.60, 0.08);
    pivot.add(upper, forearm, hand);
    return pivot;
  };
  const leftArm = makePullArm(1);
  const rightArm = makePullArm(-1);
  torso.add(leftArm, rightArm);

  enableShadows(group);

  let crawlPhase = Math.random() * Math.PI * 2;
  const setHighlighted = attachHighlightHelper(group);

  return {
    group,
    setHighlighted,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      if (state === 'dead') {
        root.position.y += (0.10 - root.position.y) * Math.min(1, dt * 8);
        torso.rotation.x += (Math.PI * 0.5 - torso.rotation.x) * Math.min(1, dt * 8);
        leftArm.rotation.x = -1.2;
        rightArm.rotation.x = -1.0;
        return;
      }

      const moving = speed > 0.1;
      if (moving) {
        crawlPhase += dt * (8.5 + speed * 2.2);
      }

      // Alternating reaching arm-pull crawl
      const pullL = moving ? Math.sin(crawlPhase) : Math.sin(time * 2.2) * 0.12;
      const pullR = moving ? Math.sin(crawlPhase + Math.PI) : -Math.sin(time * 2.2) * 0.12;

      root.position.y = 0.24 + (moving ? Math.abs(Math.sin(crawlPhase)) * 0.045 : Math.sin(time * 2.6) * 0.012);
      torso.rotation.x = 1.18 + (moving ? Math.sin(crawlPhase * 2) * 0.06 : 0);
      torso.rotation.y = moving ? Math.cos(crawlPhase) * 0.18 : Math.sin(time * 1.8) * 0.05;

      // Reach forward (-2.55 rad) and claw backward (-1.35 rad) relative to tilted torso
      leftArm.rotation.x = -1.95 - pullL * 0.65;
      rightArm.rotation.x = -1.95 - pullR * 0.65;
      leftArm.rotation.z = 0.24 + Math.max(0, pullL) * 0.15;
      rightArm.rotation.z = -0.24 - Math.max(0, pullR) * 0.15;

      if (state === 'attack') {
        const lunge = Math.sin(time * 15);
        torso.rotation.x = 0.92;
        leftArm.rotation.x = -2.3 + lunge * 0.55;
        rightArm.rotation.x = -2.3 - lunge * 0.55;
      }

      head.rotation.y = Math.sin(time * 3.1) * 0.16;
    },
  };
}

/**
 * Human Defenders & Nemeses.
 * CRITICAL: When `state === 'injured'`, human drops low to the ground crawling/limping
 * (blast-injured!) so Alpha Z can visually spot and bite them into a legless Crawler!
 */
export function createHumanMesh(archetype: HumanArchetype): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const skinMat = makeStdMat(0xd4a586, 0.72, 0.02);
  const darkPants = makeStdMat(0x252c38, 0.85, 0.06);
  const bootMat = makeStdMat(0x1f1a17, 0.8, 0.1);
  const metalMat = makeStdMat(0x28303b, 0.35, 0.72);

  const isTall = archetype === 'nemesis_mara' || archetype === 'nemesis_dale';
  const scale = isTall ? 1.07 : 1.0;

  const torso = new THREE.Group();
  torso.position.y = 0.94 * scale;
  root.add(torso);

  // Archetype jacket / vest colors
  let jacketColor = 0x334155;
  if (archetype === 'shotgunner') jacketColor = 0x1e2530;
  else if (archetype === 'sniper') jacketColor = 0x353f35;
  else if (archetype === 'pyro') jacketColor = 0xd97706;
  else if (archetype === 'nemesis_dale') jacketColor = 0x9b8b65; // khaki HOA watch vest
  else if (archetype === 'nemesis_mara') jacketColor = 0x1e293b; // municipal tactical long coat

  const jacketMat = makeStdMat(jacketColor, 0.8, 0.06);
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.46 * scale, 0.56 * scale, 0.28 * scale),
    jacketMat
  );
  chest.position.y = 0.24 * scale;
  torso.add(chest);

  // Archetype torso details
  if (archetype === 'guard') {
    // Orange hi-vis vest + reflective yellow stripes (matches 01_scout_lighting_keyart.jpg)
    const hiVis = makeStdMat(0xf97316, 0.58, 0.05);
    const stripe = makeStdMat(0xfde047, 0.35, 0.25, { emissive: 0x713f12, emissiveIntensity: 0.35 });
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.46, 0.31), hiVis);
    vest.position.y = 0.24;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.08, 0.325), stripe);
    band.position.y = 0.14;
    torso.add(vest, band);
  } else if (archetype === 'shotgunner') {
    // Heavy dark tactical armor plates + shoulder pads
    const armorMat = makeStdMat(0x161c26, 0.52, 0.28);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.34), armorMat);
    plate.position.y = 0.26;
    torso.add(plate);
  } else if (archetype === 'pyro') {
    // Hazard orange dual fuel tank backpack
    const tankMat = makeStdMat(0xea580c, 0.42, 0.35);
    const tankGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.48, 10);
    const tankL = new THREE.Mesh(tankGeo, tankMat);
    tankL.position.set(0.11, 0.28, -0.22);
    const tankR = new THREE.Mesh(tankGeo, tankMat);
    tankR.position.set(-0.11, 0.28, -0.22);
    const hazardBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.08, 0.32),
      makeStdMat(0xfacc15, 0.45, 0.1)
    );
    hazardBand.position.y = 0.18;
    torso.add(tankL, tankR, hazardBand);
  } else if (archetype === 'nemesis_dale') {
    // Khaki HOA watch vest + gold badge + megaphone on hip
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.07, 0.03),
      makeStdMat(0xfacc15, 0.3, 0.7, { emissive: 0x854d0e, emissiveIntensity: 0.4 })
    );
    badge.position.set(0.12, 0.34, 0.16);
    const megaphone = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.22, 8),
      makeStdMat(0xe2e8f0, 0.4, 0.2)
    );
    megaphone.rotation.z = Math.PI * 0.4;
    megaphone.position.set(0.28, 0.0, 0.05);
    torso.add(badge, megaphone);
  } else if (archetype === 'nemesis_mara') {
    // Municipal tactical long trench coat skirt + gold/amber rank stripes
    const coatLower = new THREE.Mesh(
      new THREE.BoxGeometry(0.50, 0.44, 0.32),
      makeStdMat(0x162032, 0.78, 0.08)
    );
    coatLower.position.y = -0.20;
    const rankTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.51, 0.05, 0.31),
      makeStdMat(0xf59e0b, 0.35, 0.4, { emissive: 0x78350f, emissiveIntensity: 0.45 })
    );
    rankTrim.position.y = 0.40;
    torso.add(coatLower, rankTrim);
  }

  // Head + Headgear
  const head = new THREE.Group();
  head.position.set(0, 0.55 * scale, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.25, 0.23), skinMat);
  skull.position.y = 0.13;
  head.add(skull);

  if (archetype === 'guard' || archetype === 'nemesis_dale') {
    // Patrol cap / HOA baseball cap
    const capColor = archetype === 'nemesis_dale' ? 0x786747 : 0x1e293b;
    const capMat = makeStdMat(capColor, 0.85, 0.05);
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.10, 0.25), capMat);
    dome.position.y = 0.26;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.15), capMat);
    brim.position.set(0, 0.22, 0.16);
    head.add(dome, brim);
  } else if (archetype === 'shotgunner' || archetype === 'nemesis_mara' || archetype === 'sniper') {
    // Tactical helmet + glowing visor
    const helmetMat = makeStdMat(archetype === 'sniper' ? 0x2c362e : 0x161e2b, 0.48, 0.25);
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.16, 0.28), helmetMat);
    helmet.position.y = 0.24;
    const visorColor = archetype === 'nemesis_mara' ? 0xf59e0b : 0x38bdf8;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.075, 0.06),
      new THREE.MeshStandardMaterial({
        color: visorColor,
        emissive: visorColor,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      })
    );
    visor.position.set(0, 0.16, 0.115);
    head.add(helmet, visor);
  } else if (archetype === 'pyro') {
    // Hazard hood + respirator mask
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.27, 0.27), makeStdMat(0x27272a, 0.7, 0.15));
    hood.position.y = 0.14;
    const goggles = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.07, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.1 })
    );
    goggles.position.set(0, 0.17, 0.125);
    head.add(hood, goggles);
  }

  // Arms
  const makeArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.29 * scale, 0.44 * scale, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.32, 0.14), jacketMat);
    upper.position.y = -0.15;
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.12), jacketMat);
    fore.position.y = -0.40;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.10, 0.09), skinMat);
    hand.position.y = -0.55;
    pivot.add(upper, fore, hand);
    return pivot;
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  torso.add(leftArm, rightArm);

  // Flashlight & Weapon assembly on Right Arm
  const handEquip = new THREE.Group();
  handEquip.position.set(0, -0.54, 0.06);
  handEquip.rotation.x = Math.PI * 0.5;
  rightArm.add(handEquip);

  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xfde047,
    emissiveIntensity: 2.8,
    roughness: 0.15,
  });

  const flashlightOrigin = new THREE.Object3D();

  if (archetype === 'guard') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.24, 8), metalMat);
    body.rotation.x = Math.PI / 2;
    body.position.z = 0.12;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 8), lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.245;
    flashlightOrigin.position.set(0, 0, 0.26);
    handEquip.add(body, lens, flashlightOrigin);
  } else if (archetype === 'pyro') {
    // Flare / Flame torch
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 8), metalMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.20;
    const flameTip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), lensMat);
    flameTip.position.z = 0.44;
    lensMat.color.setHex(0xf97316);
    lensMat.emissive.setHex(0xf97316);
    flashlightOrigin.position.set(0, 0, 0.46);
    handEquip.add(shaft, flameTip, flashlightOrigin);
  } else {
    // Firearm (Shotgun / Sniper Rifle / Carbine) + Underbarrel tactical flashlight
    const barrelLen = archetype === 'sniper' ? 0.78 : archetype === 'nemesis_mara' ? 0.62 : 0.56;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.10, 0.28), metalMat);
    receiver.position.set(0, 0.02, 0.10);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, barrelLen, 8), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.18 + barrelLen * 0.5);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 8), lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.02, 0.48);
    flashlightOrigin.position.set(0, -0.02, 0.52);
    handEquip.add(receiver, barrel, lens, flashlightOrigin);

    if (archetype === 'sniper') {
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.24, 8), metalMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.11, 0.18);
      handEquip.add(scope);
    }
  }

  // Legs
  const makeLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.125 * scale, 0.90 * scale, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78 * scale, 0.17), darkPants);
    leg.position.y = -0.39 * scale;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), bootMat);
    boot.position.set(0, -0.83 * scale, 0.04);
    pivot.add(leg, boot);
    return pivot;
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);
  root.add(leftLeg, rightLeg);

  enableShadows(group);

  let walkPhase = Math.random() * Math.PI * 2;
  const setHighlighted = attachHighlightHelper(group);

  return {
    group,
    flashlightOrigin,
    setHighlighted,
    setFlashlightColor(hex: number, intensity = 2.8) {
      lensMat.color.setHex(hex);
      lensMat.emissive.setHex(hex);
      lensMat.emissiveIntensity = intensity;
    },
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      if (state === 'dead') {
        root.position.y += (0.14 - root.position.y) * Math.min(1, dt * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, dt * 8);
        return;
      }

      // CRITICAL: Blast-injured state — drops low to ground crawling/limping so player
      // visually sees they can bite this human to create a legless Crawler!
      if (state === 'injured') {
        root.position.y += (-0.64 - root.position.y) * Math.min(1, dt * 9);
        root.rotation.x += (1.16 - root.rotation.x) * Math.min(1, dt * 9);
        const crawlPulse = Math.sin(time * 5.2);
        torso.rotation.x = 0.08;
        torso.rotation.z = crawlPulse * 0.12;
        head.rotation.x = -0.85 + Math.sin(time * 3.8) * 0.1;
        head.rotation.y = Math.sin(time * 2.5) * 0.25;
        // Frantic crawling/reaching arm motion on ground
        leftArm.rotation.x = -1.95 - crawlPulse * 0.45;
        rightArm.rotation.x = -1.95 + crawlPulse * 0.45;
        // Injured trailing legs dragging weakly behind
        leftLeg.rotation.x = 0.22 + crawlPulse * 0.08;
        rightLeg.rotation.x = 0.34 - crawlPulse * 0.08;
        return;
      }

      // Upright patrol / alert / firing pose
      root.rotation.x += (0 - root.rotation.x) * Math.min(1, dt * 10);
      const moving = speed > 0.1;
      if (moving) {
        walkPhase += dt * (4.8 + speed * 1.9);
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const bob = moving ? Math.abs(Math.cos(walkPhase)) * 0.045 : Math.sin(time * 2.0) * 0.01;
      root.position.y += (bob - root.position.y) * Math.min(1, dt * 12);
      torso.rotation.x = moving ? 0.08 : 0.02;
      torso.rotation.z = 0;

      leftLeg.rotation.x = swing * 0.65;
      rightLeg.rotation.x = -swing * 0.65;

      const recoil = state === 'attack' ? Math.sin(time * 24) * 0.14 : 0;
      if (archetype === 'guard') {
        // Hold flashlight forward at waist/chest level, scanning slightly
        rightArm.rotation.x = -1.32 + recoil;
        rightArm.rotation.y = Math.sin(time * 1.6) * 0.14;
        leftArm.rotation.x = swing * 0.45;
      } else {
        // Two-handed weapon / torch ready stance
        rightArm.rotation.x = -1.42 + recoil;
        rightArm.rotation.y = 0.2;
        leftArm.rotation.x = -1.24 + recoil;
        leftArm.rotation.y = -0.38;
      }

      head.rotation.x = 0;
      head.rotation.y = moving ? 0 : Math.sin(time * 1.4) * 0.28;
    },
  };
}

/**
 * Rich stylized 3D modular obstacles for EVERY ObstacleDef['kind'] in src/types.ts.
 * Group is placed at (def.x, 0, def.z) with rotation.y = def.rotY ?? 0.
 */
export function createObstacleMesh(def: ObstacleDef): ObstacleMeshHandle {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);
  group.rotation.y = def.rotY ?? 0;

  const { w, d, h } = def;
  const setHighlighted = attachHighlightHelper(group);
  const handle: ObstacleMeshHandle = {
    group,
    setHighlighted,
  };

  switch (def.kind) {
    case 'wall_concrete': {
      const concreteTex = createConcreteTexture().clone();
      concreteTex.repeat.set(Math.max(1, w / 2.5), Math.max(1, h / 2.5));
      concreteTex.needsUpdate = true;

      const wallMat = new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0x9aa6b5,
        roughness: 0.84,
        metalness: 0.06,
      });
      const capMat = makeStdMat(0x475569, 0.78, 0.1);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h * 0.5;
      group.add(body);

      const coping = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.14, d + 0.12), capMat);
      coping.position.y = h + 0.05;
      group.add(coping);

      // Subtle concrete pilasters along wide walls
      if (w >= 3) {
        const pilGeo = new THREE.BoxGeometry(0.28, h + 0.06, d + 0.14);
        const p1 = new THREE.Mesh(pilGeo, capMat);
        p1.position.set(-w * 0.5 + 0.16, h * 0.5, 0);
        const p2 = p1.clone();
        p2.position.x = w * 0.5 - 0.16;
        group.add(p1, p2);
      }
      break;
    }

    case 'wall_wood_weak': {
      const woodTex = createWoodPlankTexture().clone();
      woodTex.repeat.set(Math.max(1, w / 2), Math.max(1, h / 2));
      woodTex.needsUpdate = true;

      const plankMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xc2986d,
        roughness: 0.88,
        metalness: 0.02,
      });
      const braceMat = makeStdMat(0x523924, 0.9, 0.02);

      const intactGroup = new THREE.Group();
      const brokenGroup = new THREE.Group();
      brokenGroup.visible = false;
      group.add(intactGroup, brokenGroup);

      // Slightly uneven vertical plank barricade with a jagged cracked notch
      const plankCount = Math.max(4, Math.min(12, Math.round(w * 2.2)));
      const pW = w / plankCount;
      for (let i = 0; i < plankCount; i++) {
        const isCenterCrack = i === Math.floor(plankCount / 2);
        const pH = h * (isCenterCrack ? 0.76 : 0.94 + ((i * 37) % 10) * 0.012);
        const plank = new THREE.Mesh(
          new THREE.BoxGeometry(pW * 0.92, pH, Math.max(0.12, d * 0.75)),
          plankMat
        );
        plank.position.set(-w * 0.5 + pW * (i + 0.5), pH * 0.5, ((i % 2) - 0.5) * 0.03);
        plank.rotation.z = isCenterCrack ? 0.08 : ((i % 3) - 1) * 0.025;
        intactGroup.add(plank);
      }

      // Cross braces & warning cracked slats
      const brace1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.18, d + 0.06), braceMat);
      brace1.position.set(0, h * 0.3, 0);
      const brace2 = brace1.clone();
      brace2.position.y = h * 0.72;
      brace2.rotation.z = -0.06;
      intactGroup.add(brace1, brace2);

      // Destroyed rubble state (low scattered splinters)
      for (let i = 0; i < 6; i++) {
        const rubble = new THREE.Mesh(
          new THREE.BoxGeometry(0.24 + (i % 3) * 0.18, 0.08, 0.55 + (i % 2) * 0.3),
          plankMat
        );
        rubble.position.set(-w * 0.35 + (i / 5) * w * 0.7, 0.05, ((i % 3) - 1) * 0.32);
        rubble.rotation.y = i * 1.1;
        rubble.rotation.z = 0.08;
        brokenGroup.add(rubble);
      }

      handle.setDestroyed = () => {
        intactGroup.visible = false;
        brokenGroup.visible = true;
        setHighlighted(null);
      };
      break;
    }

    case 'fence_chainlink': {
      const chainTex = createChainlinkTexture().clone();
      const span = Math.max(w, d);
      chainTex.repeat.set(Math.max(1, span * 1.1), Math.max(1, h * 0.9));
      chainTex.needsUpdate = true;

      const meshMat = new THREE.MeshStandardMaterial({
        map: chainTex,
        transparent: true,
        alphaTest: 0.18,
        side: THREE.DoubleSide,
        roughness: 0.45,
        metalness: 0.65,
      });
      const postMat = makeStdMat(0x526070, 0.42, 0.72);
      const barbMat = makeStdMat(0x94a3b8, 0.35, 0.8);

      const isAlongX = w >= d;
      const panelGeo = isAlongX
        ? new THREE.PlaneGeometry(w, h)
        : new THREE.PlaneGeometry(d, h);
      const panel = new THREE.Mesh(panelGeo, meshMat);
      panel.position.y = h * 0.5;
      if (!isAlongX) panel.rotation.y = Math.PI / 2;
      panel.castShadow = false;
      group.add(panel);

      // Top rail & vertical fence posts
      const postCount = Math.max(2, Math.ceil(span / 2.6) + 1);
      const postGeo = new THREE.CylinderGeometry(0.05, 0.05, h + 0.18, 6);
      for (let i = 0; i < postCount; i++) {
        const t = i / (postCount - 1) - 0.5;
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(isAlongX ? t * w : 0, (h + 0.18) * 0.5, isAlongX ? 0 : t * d);
        group.add(post);

        // Angled barbed-wire extension arm
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.04), postMat);
        arm.position.set(post.position.x, h + 0.18, post.position.z);
        arm.rotation.x = 0.48;
        group.add(arm);
      }

      const topRail = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? w : 0.07, 0.06, isAlongX ? 0.07 : d),
        postMat
      );
      topRail.position.y = h;
      group.add(topRail);

      // Coiled barbed-wire top accent rings
      const coilCount = Math.max(3, Math.floor(span * 1.4));
      const coilGeo = new THREE.TorusGeometry(0.14, 0.014, 5, 10);
      for (let i = 0; i < coilCount; i++) {
        const t = (i + 0.5) / coilCount - 0.5;
        const coil = new THREE.Mesh(coilGeo, barbMat);
        coil.position.set(isAlongX ? t * w : 0, h + 0.24, isAlongX ? 0 : t * d);
        coil.rotation.y = isAlongX ? 0.4 : Math.PI / 2 + 0.4;
        group.add(coil);
      }
      break;
    }

    case 'gate': {
      const frameMat = makeStdMat(0x334155, 0.45, 0.65);
      const barMat = makeStdMat(0x475569, 0.4, 0.72);
      const boothMat = makeStdMat(0x283548, 0.68, 0.22);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: def.locked ? 0x38bdf8 : 0x4ade80,
        emissive: def.locked ? 0x38bdf8 : 0x4ade80,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      });

      const isAlongX = w >= d;
      const span = Math.max(w, d);

      // Gate posts + overhead crossbar
      const postGeo = new THREE.BoxGeometry(0.22, h + 0.2, 0.22);
      const pLeft = new THREE.Mesh(postGeo, frameMat);
      pLeft.position.set(isAlongX ? -w * 0.5 : 0, (h + 0.2) * 0.5, isAlongX ? 0 : -d * 0.5);
      const pRight = new THREE.Mesh(postGeo, frameMat);
      pRight.position.set(isAlongX ? w * 0.5 : 0, (h + 0.2) * 0.5, isAlongX ? 0 : d * 0.5);
      group.add(pLeft, pRight);

      // Sliding metal security gate leaf
      const gateLeaf = new THREE.Group();
      group.add(gateLeaf);

      const leafTop = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? w * 0.94 : 0.1, 0.1, isAlongX ? 0.1 : d * 0.94),
        frameMat
      );
      leafTop.position.y = h - 0.1;
      const leafBot = leafTop.clone();
      leafBot.position.y = 0.18;
      gateLeaf.add(leafTop, leafBot);

      const barCount = Math.max(5, Math.floor(span * 3.2));
      const barGeo = new THREE.BoxGeometry(0.045, h - 0.22, 0.045);
      for (let i = 0; i < barCount; i++) {
        const t = i / (barCount - 1) - 0.5;
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set(
          isAlongX ? t * w * 0.9 : 0,
          h * 0.5 + 0.04,
          isAlongX ? 0 : t * d * 0.9
        );
        gateLeaf.add(bar);
      }

      // Compact guard security booth attached on one side
      const booth = new THREE.Group();
      booth.position.set(
        isAlongX ? w * 0.5 + 0.55 : 0.55,
        0,
        isAlongX ? 0.25 : d * 0.5 + 0.55
      );
      const boothBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, Math.min(2.3, h + 0.2), 0.95), boothMat);
      boothBody.position.y = boothBody.geometry.parameters.height * 0.5;
      const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 1.15), frameMat);
      boothRoof.position.y = boothBody.geometry.parameters.height + 0.06;
      const boothWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.55, 0.98),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0c4a6e,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        })
      );
      boothWindow.position.y = boothBody.geometry.parameters.height * 0.68;
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 8), beaconMat);
      beacon.position.y = boothBody.geometry.parameters.height + 0.18;
      booth.add(boothBody, boothRoof, boothWindow, beacon);
      group.add(booth);

      // Smooth gate-slide animation controller
      let slideRaf = 0;
      let currentSlide = def.locked ? 0 : 1;
      const applySlide = (val: number) => {
        const offset = val * span * 0.88;
        if (isAlongX) {
          gateLeaf.position.x = -offset;
        } else {
          gateLeaf.position.z = -offset;
        }
      };
      applySlide(currentSlide);

      handle.setGateOpen = (open: boolean) => {
        const target = open ? 1 : 0;
        const col = open ? 0x4ade80 : 0x38bdf8;
        beaconMat.color.setHex(col);
        beaconMat.emissive.setHex(col);

        if (slideRaf) cancelAnimationFrame(slideRaf);
        const start = currentSlide;
        const startTime = performance.now();
        const dur = 520;
        const step = (now: number) => {
          const p = Math.min(1, (now - startTime) / dur);
          const eased = 1 - Math.pow(1 - p, 3);
          currentSlide = start + (target - start) * eased;
          applySlide(currentSlide);
          if (p < 1) {
            slideRaf = requestAnimationFrame(step);
          } else {
            slideRaf = 0;
          }
        };
        slideRaf = requestAnimationFrame(step);
      };
      break;
    }

    case 'vent': {
      // Low crawl opening with cyan glow frame specifically signaling legless Crawler access
      const ductMat = makeStdMat(0x334155, 0.55, 0.55);
      const interiorMat = makeStdMat(0x090d16, 0.95, 0.0);
      const cyanGlowMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.9,
        roughness: 0.2,
      });

      const ventH = Math.max(0.75, Math.min(1.15, h));
      const outer = new THREE.Mesh(new THREE.BoxGeometry(w, ventH, d), ductMat);
      outer.position.y = ventH * 0.5;
      group.add(outer);

      const opening = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.76, ventH * 0.68, d + 0.04),
        interiorMat
      );
      opening.position.y = ventH * 0.36;
      group.add(opening);

      // Bent-open vent grate slats
      for (let i = 0; i < 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.04, 0.05), ductMat);
        slat.position.set(0, ventH * 0.56 + i * 0.09, d * 0.5 + 0.04);
        slat.rotation.z = (i - 1) * 0.08;
        group.add(slat);
      }

      // Glowing cyan crawl-frame border (front & back)
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.06, d + 0.08), cyanGlowMat);
      topBar.position.y = ventH * 0.74;
      const sideGeo = new THREE.BoxGeometry(0.06, ventH * 0.74, d + 0.08);
      const leftBar = new THREE.Mesh(sideGeo, cyanGlowMat);
      leftBar.position.set(-w * 0.42, ventH * 0.37, 0);
      const rightBar = leftBar.clone();
      rightBar.position.x = w * 0.42;
      group.add(topBar, leftBar, rightBar);
      break;
    }

    case 'hedge': {
      // Layered dark stylized suburban foliage (01_scout_lighting_keyart.jpg)
      const leafDark = makeStdMat(0x1b3324, 0.88, 0.02);
      const leafMid = makeStdMat(0x254430, 0.84, 0.02);
      const leafTip = makeStdMat(0x2f563d, 0.80, 0.03);

      const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.86, d * 0.92), leafDark);
      core.position.y = h * 0.43;
      group.add(core);

      const countX = Math.max(2, Math.round(w * 1.1));
      const countZ = Math.max(1, Math.round(d * 1.1));
      const tuftGeo = new THREE.DodecahedronGeometry(Math.min(0.55, Math.max(0.32, h * 0.38)), 0);
      for (let ix = 0; ix < countX; ix++) {
        for (let iz = 0; iz < countZ; iz++) {
          const tx = countX === 1 ? 0 : (ix / (countX - 1) - 0.5) * (w * 0.75);
          const tz = countZ === 1 ? 0 : (iz / (countZ - 1) - 0.5) * (d * 0.75);
          const tuft = new THREE.Mesh(tuftGeo, (ix + iz) % 2 === 0 ? leafMid : leafTip);
          tuft.position.set(tx, h * 0.65 + ((ix * 7 + iz * 13) % 5) * 0.04, tz);
          tuft.scale.set(1.15, 0.85, 1.1);
          tuft.rotation.y = (ix + iz) * 0.9;
          group.add(tuft);
        }
      }
      break;
    }

    case 'dumpster': {
      const steelMat = makeStdMat(0x274046, 0.62, 0.36);
      const rustMat = makeStdMat(0x4a3428, 0.82, 0.25);
      const lidMat = makeStdMat(0x171b22, 0.72, 0.15);

      const tub = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.82, d), steelMat);
      tub.position.y = h * 0.48;
      group.add(tub);

      // Forklift side pockets & grime strip
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h * 0.18, d * 0.32), rustMat);
      pocket.position.set(0, h * 0.52, 0);
      group.add(pocket);

      // Sloped black plastic double lids
      const lidL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.1, d + 0.08), lidMat);
      lidL.position.set(-w * 0.25, h * 0.93, 0);
      lidL.rotation.x = 0.08;
      const lidR = lidL.clone();
      lidR.position.x = w * 0.25;
      lidR.rotation.x = 0.12;
      group.add(lidL, lidR);

      // 4 Casters
      const wheelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.07, 8);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, lidMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx * (w * 0.42), 0.08, sz * (d * 0.4));
          group.add(wheel);
        }
      }
      break;
    }

    case 'crate': {
      const woodTex = createWoodPlankTexture();
      const crateMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xa68056,
        roughness: 0.86,
      });
      const frameMat = makeStdMat(0x5c432b, 0.9, 0.03);

      const intact = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.94, d * 0.94), crateMat);
      box.position.y = h * 0.5;
      intact.add(box);

      // Perimeter framing bands
      const topFrame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), frameMat);
      topFrame.position.y = h - 0.06;
      const botFrame = topFrame.clone();
      botFrame.position.y = 0.06;
      intact.add(topFrame, botFrame);
      group.add(intact);

      handle.setDestroyed = () => {
        intact.visible = false;
        setHighlighted(null);
      };
      break;
    }

    case 'building': {
      const concreteTex = createConcreteTexture().clone();
      concreteTex.repeat.set(Math.max(1, w / 3.5), Math.max(1, h / 3.5));
      concreteTex.needsUpdate = true;

      const facadeMat = new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0x5c6878,
        roughness: 0.85,
        metalness: 0.05,
      });
      const roofMat = makeStdMat(0x263142, 0.82, 0.12);
      const trimMat = makeStdMat(0x1e293b, 0.78, 0.15);
      const litWinMat = new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xd97706,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      });
      const darkWinMat = makeStdMat(0x141d2c, 0.3, 0.4);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
      body.position.y = h * 0.5;
      group.add(body);

      // Roof overhang & parapet rim
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.24, d + 0.36), roofMat);
      roof.position.y = h + 0.12;
      group.add(roof);

      // Rooftop HVAC unit / skylight for blueprint silhouette richness
      if (w >= 3 && d >= 3) {
        const hvac = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(1.4, w * 0.25), 0.55, Math.min(1.1, d * 0.22)),
          trimMat
        );
        hvac.position.set(w * 0.2, h + 0.48, -d * 0.18);
        group.add(hvac);
      }

      // Stylized windows along front & back facades
      const winCount = Math.max(1, Math.min(4, Math.floor(w / 2.2)));
      for (let i = 0; i < winCount; i++) {
        const wx = winCount === 1 ? 0 : (i / (winCount - 1) - 0.5) * (w - 1.4);
        const mat = i % 2 === 0 ? litWinMat : darkWinMat;
        const winFront = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 0.08), mat);
        winFront.position.set(wx, Math.min(h - 1.1, h * 0.55), d * 0.5 + 0.02);
        const winBack = winFront.clone();
        winBack.position.z = -d * 0.5 - 0.02;
        group.add(winFront, winBack);
      }
      break;
    }

    case 'watchtower': {
      const woodTex = createWoodPlankTexture();
      const timberMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0x8b6b4a,
        roughness: 0.88,
      });
      const darkWoodMat = makeStdMat(0x4a3522, 0.9, 0.04);
      const roofMat = makeStdMat(0x363a42, 0.82, 0.15);

      const towerH = Math.max(3.6, h);
      const deckY = towerH * 0.62;
      const bw = Math.max(2.0, w);
      const bd = Math.max(2.0, d);

      // 4 sturdy corner timber stilts
      const stiltGeo = new THREE.BoxGeometry(0.18, towerH, 0.18);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const stilt = new THREE.Mesh(stiltGeo, darkWoodMat);
          stilt.position.set(sx * (bw * 0.44), towerH * 0.5, sz * (bd * 0.44));
          group.add(stilt);
        }
      }

      // Cross-braces under platform
      const braceLen = Math.hypot(bw * 0.85, deckY * 0.9);
      const braceGeo = new THREE.BoxGeometry(0.10, braceLen, 0.10);
      for (const sz of [-1, 1]) {
        const b1 = new THREE.Mesh(braceGeo, darkWoodMat);
        b1.position.set(0, deckY * 0.48, sz * bd * 0.44);
        b1.rotation.z = Math.atan2(bw * 0.85, deckY * 0.9);
        const b2 = b1.clone();
        b2.rotation.z = -b1.rotation.z;
        group.add(b1, b2);
      }

      // Platform deck + timber parapet railing
      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, 0.18, bd + 0.2), timberMat);
      deck.position.y = deckY;
      group.add(deck);

      const wallH = 0.92;
      const paraFront = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.16, wallH, 0.12), timberMat);
      paraFront.position.set(0, deckY + wallH * 0.5, bd * 0.48);
      const paraBack = paraFront.clone();
      paraBack.position.z = -bd * 0.48;
      const paraLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, wallH, bd + 0.16), timberMat);
      paraLeft.position.set(-bw * 0.48, deckY + wallH * 0.5, 0);
      const paraRight = paraLeft.clone();
      paraRight.position.x = bw * 0.48;
      group.add(paraFront, paraBack, paraLeft, paraRight);

      // Peaked watchtower roof (matches 01_scout_lighting_keyart.jpg)
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(bw, bd) * 0.86, 0.95, 4),
        roofMat
      );
      roof.position.y = towerH + 0.42;
      roof.rotation.y = Math.PI / 4;
      group.add(roof);

      // Rotating floodlight head exposed on spotlightPivot
      const spotlightPivot = new THREE.Object3D();
      spotlightPivot.position.set(0, deckY + 1.25, 0);
      group.add(spotlightPivot);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.26, 0.30),
        makeStdMat(0x1f2937, 0.4, 0.7)
      );
      housing.position.set(0, 0, bd * 0.44);
      const lampLens = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.18, 0.04),
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf59e0b,
          emissiveIntensity: 3.0,
          roughness: 0.15,
        })
      );
      lampLens.position.set(0, 0, bd * 0.44 + 0.16);
      spotlightPivot.add(housing, lampLens);

      handle.spotlightPivot = spotlightPivot;
      break;
    }

    case 'generator': {
      const yellowMat = makeStdMat(0xd99b18, 0.52, 0.34);
      const steelMat = makeStdMat(0x334155, 0.48, 0.62);
      const grilleMat = makeStdMat(0x111827, 0.72, 0.4);
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x4ade80,
        emissiveIntensity: 2.6,
        roughness: 0.2,
      });

      const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.16, d + 0.12), steelMat);
      base.position.y = 0.08;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.84, d), yellowMat);
      body.position.y = h * 0.42 + 0.14;
      const vent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, h * 0.45, d + 0.04), grilleMat);
      vent.position.y = h * 0.52;
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.45, 8), steelMat);
      exhaust.position.set(w * 0.32, h + 0.16, -d * 0.25);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), ledMat);
      led.position.set(-w * 0.28, h + 0.08, d * 0.25);

      group.add(base, body, vent, exhaust, led);

      handle.setGeneratorActive = (active: boolean) => {
        const col = active ? 0x4ade80 : 0xef4444;
        ledMat.color.setHex(col);
        ledMat.emissive.setHex(col);
        ledMat.emissiveIntensity = active ? 2.6 : 0.7;
      };
      break;
    }

    case 'propane': {
      const redMat = makeStdMat(0xdc2626, 0.38, 0.35, {
        emissive: 0x450a0a,
        emissiveIntensity: 0.35,
      });
      const stripeMat = makeStdMat(0xfacc15, 0.45, 0.15);
      const brassMat = makeStdMat(0xb45309, 0.35, 0.75);

      const intact = new THREE.Group();
      const radius = Math.max(0.28, Math.min(w, d) * 0.45);
      const cylH = Math.max(0.75, h * 0.75);

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, cylH, 12), redMat);
      cyl.position.y = cylH * 0.5 + 0.06;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        redMat
      );
      dome.position.y = cylH + 0.06;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(radius + 0.015, radius + 0.015, 0.14, 12),
        stripeMat
      );
      band.position.y = cylH * 0.58;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 8), brassMat);
      valve.position.y = cylH + radius + 0.06;
      intact.add(cyl, dome, band, valve);

      const scorch = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.6, radius * 1.8, 0.04, 12),
        makeStdMat(0x111318, 0.96, 0.0)
      );
      scorch.position.y = 0.02;
      scorch.visible = false;

      group.add(intact, scorch);

      handle.setDestroyed = () => {
        intact.visible = false;
        scorch.visible = true;
        setHighlighted(null);
      };
      break;
    }

    case 'vehicle': {
      // Stylized suburban pickup truck / utility van
      const bodyMat = makeStdMat(0x3a4d63, 0.42, 0.35);
      const cabinGlass = makeStdMat(0x111a28, 0.18, 0.55);
      const tireMat = makeStdMat(0x14171d, 0.88, 0.05);
      const bumperMat = makeStdMat(0x475569, 0.45, 0.65);
      const headLightMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      });

      const isAlongZ = d >= w;
      const len = Math.max(w, d);
      const wid = Math.min(w, d);

      const rig = new THREE.Group();
      if (!isAlongZ) rig.rotation.y = Math.PI / 2;
      group.add(rig);

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.94, h * 0.46, len * 0.96), bodyMat);
      chassis.position.y = h * 0.36;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.84, h * 0.42, len * 0.46), bodyMat);
      cabin.position.set(0, h * 0.74, len * 0.06);
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.86, h * 0.30, len * 0.48), cabinGlass);
      windshield.position.set(0, h * 0.74, len * 0.06);

      const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.98, 0.18, 0.18), bumperMat);
      frontBumper.position.set(0, 0.28, len * 0.48);
      const rearBumper = frontBumper.clone();
      rearBumper.position.z = -len * 0.48;

      const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.06), headLightMat);
      hlL.position.set(wid * 0.32, h * 0.42, len * 0.49);
      const hlR = hlL.clone();
      hlR.position.x = -wid * 0.32;

      rig.add(chassis, cabin, windshield, frontBumper, rearBumper, hlL, hlR);

      const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, tireMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx * (wid * 0.46), 0.32, sz * (len * 0.30));
          rig.add(wheel);
        }
      }
      break;
    }
  }

  enableShadows(group);
  return handle;
}
