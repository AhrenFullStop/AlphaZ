import * as THREE from 'three';
import type {
  BuildingInteriorDef,
  HumanArchetype,
  ObstacleDef,
  WeaponId,
  ZombieClass,
} from '../types';
import {
  createChainlinkTexture,
  createClapboardSidingTexture,
  createConcreteTexture,
  createCorrugatedRoofTexture,
  createFoliageTexture,
  createInteriorFloorTexture,
  createRustedSteelTexture,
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

export interface BuildingInteriorHandle {
  id: string;
  group: THREE.Group;
  setRoofOpacity(opacity: number): void;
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
      opacity: 0.96,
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
        segs.scale.multiplyScalar(1.016);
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
  const gunMetal = makeStdMat(0x232933, 0.36, 0.72);
  const darkGrip = makeStdMat(0x151920, 0.85, 0.15);
  const woodStock = makeStdMat(0x69452a, 0.72, 0.05);

  const pistolGroup = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.24), gunMetal);
  pSlide.position.set(0, 0.04, 0.12);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.07), darkGrip);
  pGrip.position.set(0, -0.04, 0.02);
  pGrip.rotation.x = -0.22;
  const pSuppressor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.22, 8),
    makeStdMat(0x181d24, 0.45, 0.65)
  );
  pSuppressor.rotation.x = Math.PI / 2;
  pSuppressor.position.set(0, 0.045, 0.33);
  pistolGroup.add(pSlide, pGrip, pSuppressor);
  pistolGroup.visible = false;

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
 * Alpha Z — Matching 01_scout_lighting_keyart.jpg & 03_zombie_class_lineup.jpg:
 * Weathered olive hooded parka with shoulder patches, cross-body leather satchel strap,
 * cargo pants, laced boots, glowing pale-emerald eyes (#4ade80), AND full 2-segment
 * articulated limbs (knees + elbows) so CROUCH-SNEAK drops unmistakably low into a
 * predator stalking/kneeling silhouette!
 */
export function createAlphaZMesh(): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const parkaMat = makeStdMat(0x525f3f, 0.80, 0.04);
  const parkaDarkMat = makeStdMat(0x3c462e, 0.85, 0.04);
  const patchMat = makeStdMat(0x6b6047, 0.86, 0.04);
  const strapMat = makeStdMat(0x4a3321, 0.72, 0.12);
  const pantsMat = makeStdMat(0x323b2f, 0.86, 0.04);
  const bootMat = makeStdMat(0x4a3524, 0.78, 0.08);
  const skinMat = makeStdMat(0x889b8a, 0.72, 0.04);
  const hairMat = makeStdMat(0x332820, 0.90, 0.03);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x4ade80,
    emissiveIntensity: 2.8,
    roughness: 0.18,
  });

  // Pelvis anchor (moves deeply downward on crouch)
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.96;
  root.add(pelvis);

  const hipsMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.26), parkaDarkMat);
  hipsMesh.position.y = -0.02;
  pelvis.add(hipsMesh);

  // Upper Torso (pitches sharply forward +0.68 rad during crouch!)
  const torso = new THREE.Group();
  torso.position.y = 0.06;
  pelvis.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.29), parkaMat);
  chest.position.y = 0.28;
  torso.add(chest);

  // Parka hem tails & front placket
  const coatTail = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.19, 0.31), parkaDarkMat);
  coatTail.position.set(0, -0.04, -0.01);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.06, 0.31), strapMat);
  belt.position.set(0, 0.08, 0);
  torso.add(coatTail, belt);

  // Cross-body leather satchel strap & side pouch (matching 01_scout_lighting_keyart.jpg)
  const crossStrap = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.68, 0.315), strapMat);
  crossStrap.position.set(0, 0.28, 0);
  crossStrap.rotation.z = -0.62;
  const sidePouch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.21, 0.18), strapMat);
  sidePouch.position.set(0.28, 0.04, -0.04);
  torso.add(crossStrap, sidePouch);

  // Back field pack + stitched shoulder patch
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.17), patchMat);
  pack.position.set(0, 0.29, -0.22);
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.10, 0.18), parkaDarkMat);
  packFlap.position.set(0, 0.45, -0.22);
  const backPatch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.02), patchMat);
  backPatch.position.set(-0.10, 0.34, -0.15);
  torso.add(pack, packFlap, backPatch);

  // Bunched parka collar & raised hood shell
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.30), parkaDarkMat);
  collar.position.set(0, 0.56, -0.02);
  torso.add(collar);

  // Head + Hood + Glowing Pale-Emerald Eyes
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.03);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.27, 0.24), skinMat);
  skull.position.y = 0.14;
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.09, 0.25), hairMat);
  hair.position.set(0, 0.25, -0.01);
  head.add(skull, hair);

  // Raised parka hood framing head
  const hoodBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.33, 0.23), parkaMat);
  hoodBack.position.set(0, 0.15, -0.055);
  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.08, 0.31), parkaMat);
  hoodTop.position.set(0, 0.30, 0.01);
  const hoodLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.29), parkaDarkMat);
  hoodLeft.position.set(0.15, 0.15, 0);
  const hoodRight = hoodLeft.clone();
  hoodRight.position.x = -0.15;
  head.add(hoodBack, hoodTop, hoodLeft, hoodRight);

  const eyeGeo = new THREE.SphereGeometry(0.026, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(0.056, 0.165, 0.123);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(-0.056, 0.165, 0.123);
  head.add(leftEye, rightEye);

  // 2-Segment Articulated Arms (Shoulder -> Elbow -> Forearm + Hand)
  const makeArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.30, 0.49, 0);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.30, 0.15), parkaMat);
    upper.position.y = -0.14;
    const elbowPatch = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.09, 0.158), patchMat);
    elbowPatch.position.y = -0.27;
    shoulder.add(upper, elbowPatch);

    const elbow = new THREE.Group();
    elbow.position.y = -0.29;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.26, 0.13), parkaDarkMat);
    forearm.position.y = -0.13;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.095), skinMat);
    hand.position.y = -0.29;
    elbow.add(forearm, hand);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  torso.add(leftArm.shoulder, rightArm.shoulder);

  // Weapon mount on right forearm/hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.30, 0.05);
  weaponMount.rotation.x = Math.PI * 0.5;
  rightArm.elbow.add(weaponMount);
  const { pistolGroup, shotgunGroup } = buildWeaponMeshes();
  weaponMount.add(pistolGroup, shotgunGroup);

  // 2-Segment Articulated Legs (Hip -> Knee -> Shin + Boot) for unmistakable crouch-sneak!
  const makeLeg = (side: 1 | -1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, -0.04, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.44, 0.185), pantsMat);
    thigh.position.y = -0.22;
    const cargoPocket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.13), parkaDarkMat);
    cargoPocket.position.set(side * 0.09, -0.24, 0.01);
    hip.add(thigh, cargoPocket);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.16), pantsMat);
    shin.position.y = -0.18;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.15, 0.26), bootMat);
    boot.position.set(0, -0.41, 0.045);
    knee.add(shin, boot);

    return { hip, knee };
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);
  pelvis.add(leftLeg.hip, rightLeg.hip);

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
      crouchBlend += (targetCrouch - crouchBlend) * Math.min(1, dt * 12);

      const targetAttack = state === 'attack' ? 1 : 0;
      attackBlend += (targetAttack - attackBlend) * Math.min(1, dt * 15);

      if (state === 'dead') {
        pelvis.position.y += (0.18 - pelvis.position.y) * Math.min(1, dt * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, dt * 8);
        torso.rotation.x = 0;
        leftLeg.hip.rotation.x = 0;
        leftLeg.knee.rotation.x = 0.2;
        rightLeg.hip.rotation.x = 0.15;
        rightLeg.knee.rotation.x = 0.1;
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, dt * 10);

      const moving = speed > 0.12;
      if (moving) {
        const strideRate = crouchBlend > 0.5 ? 4.8 + speed * 2.2 : 5.6 + speed * 2.3;
        walkPhase += dt * strideRate;
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const moveBlend = moving ? 1 : 0;

      // Upright vs Deep Predator Crouch-Sneak pose (unmistakable on mobile screens!)
      const uprightBob = moving ? Math.abs(Math.cos(walkPhase)) * 0.06 : Math.sin(time * 2.2) * 0.014;
      const crouchBob = moving ? Math.abs(Math.cos(walkPhase)) * 0.045 : Math.sin(time * 2.6) * 0.012;

      // Pelvis drops -0.46m into deep stealth crouch!
      pelvis.position.y = 0.96 - 0.46 * crouchBlend + THREE.MathUtils.lerp(uprightBob, crouchBob, crouchBlend);

      // Upper torso pitches sharply forward (+0.68 rad ~ 39 deg) when sneaking vs crisp upright (+0.07 rad)
      const uprightTorsoX = moving ? 0.12 : 0.03;
      const crouchTorsoX = 0.68 + (moving ? 0.08 : 0.0);
      torso.rotation.x =
        THREE.MathUtils.lerp(uprightTorsoX, crouchTorsoX, crouchBlend) + 0.34 * attackBlend;
      torso.rotation.z = moving ? Math.sin(walkPhase) * (0.04 + 0.04 * crouchBlend) : 0;
      torso.rotation.y = crouchBlend * (moving ? -swing * 0.16 : -0.14);

      // Head tilts UP to keep glowing emerald eyes locked horizontally forward while crouched
      head.rotation.x = -torso.rotation.x * 0.84 + Math.sin(time * 1.9) * 0.03;
      head.rotation.y = state === 'idle' || (state === 'crouch' && !moving)
        ? Math.sin(time * 1.35) * 0.22
        : -torso.rotation.y * 0.5;

      // Legs: Deep bent knees in crouch (tactical kneel when idle, wide low stalking step when moving!)
      const uprightHipL = swing * 0.78;
      const uprightHipR = -swing * 0.78;
      const uprightKneeL = moving ? Math.max(0, -swing) * 0.72 + 0.08 : 0.04;
      const uprightKneeR = moving ? Math.max(0, swing) * 0.72 + 0.08 : 0.04;

      // Crouch idle kneel (left knee raised forward, right leg low back like 01_scout_lighting_keyart.jpg)
      const crouchIdleHipL = -1.28;
      const crouchIdleKneeL = 1.48;
      const crouchIdleHipR = -0.34;
      const crouchIdleKneeR = 1.62;

      // Crouch stalking walk (deeply flexed low wide steps)
      const crouchWalkHipL = -1.06 + swing * 0.66;
      const crouchWalkHipR = -1.06 - swing * 0.66;
      const crouchWalkKneeL = 1.42 + Math.max(0, -swing) * 0.45;
      const crouchWalkKneeR = 1.42 + Math.max(0, swing) * 0.45;

      const crouchHipL = THREE.MathUtils.lerp(crouchIdleHipL, crouchWalkHipL, moveBlend);
      const crouchHipR = THREE.MathUtils.lerp(crouchIdleHipR, crouchWalkHipR, moveBlend);
      const crouchKneeL = THREE.MathUtils.lerp(crouchIdleKneeL, crouchWalkKneeL, moveBlend);
      const crouchKneeR = THREE.MathUtils.lerp(crouchIdleKneeR, crouchWalkKneeR, moveBlend);

      leftLeg.hip.rotation.x = THREE.MathUtils.lerp(uprightHipL, crouchHipL, crouchBlend);
      rightLeg.hip.rotation.x = THREE.MathUtils.lerp(uprightHipR, crouchHipR, crouchBlend);
      leftLeg.knee.rotation.x = THREE.MathUtils.lerp(uprightKneeL, crouchKneeL, crouchBlend);
      rightLeg.knee.rotation.x = THREE.MathUtils.lerp(uprightKneeR, crouchKneeR, crouchBlend);
      // Slight wide predatory stance when crouched
      leftLeg.hip.rotation.z = 0.14 * crouchBlend;
      rightLeg.hip.rotation.z = -0.14 * crouchBlend;

      // Arms: elbows tucked & hands low/forward while stalking, vs upright swing or firearm aim
      if (equippedWeapon !== 'none') {
        const aimRaise = -1.12 - torso.rotation.x * 0.45 - attackBlend * 0.18;
        rightArm.shoulder.rotation.x = aimRaise;
        rightArm.shoulder.rotation.y = equippedWeapon === 'shotgun' ? 0.24 : 0.08;
        rightArm.elbow.rotation.x = -0.35;

        leftArm.shoulder.rotation.x =
          equippedWeapon === 'shotgun' ? aimRaise + 0.15 : -0.35 - crouchBlend * 0.45 + swing * 0.3;
        leftArm.shoulder.rotation.y = equippedWeapon === 'shotgun' ? -0.42 : 0;
        leftArm.elbow.rotation.x = equippedWeapon === 'shotgun' ? -0.55 : -0.65 * crouchBlend;
      } else {
        const lunge = Math.sin(time * 15) * 0.38 * attackBlend;
        const uprightArmL = -swing * 0.62;
        const uprightArmR = swing * 0.62;
        const crouchArmL = -0.65 - swing * 0.34;
        const crouchArmR = -0.82 + swing * 0.34;

        leftArm.shoulder.rotation.x =
          THREE.MathUtils.lerp(uprightArmL, crouchArmL, crouchBlend) - 1.05 * attackBlend + lunge;
        rightArm.shoulder.rotation.x =
          THREE.MathUtils.lerp(uprightArmR, crouchArmR, crouchBlend) - 1.05 * attackBlend - lunge;
        leftArm.shoulder.rotation.y = 0;
        rightArm.shoulder.rotation.y = 0;
        leftArm.shoulder.rotation.z = 0.18 * crouchBlend;
        rightArm.shoulder.rotation.z = -0.18 * crouchBlend;

        leftArm.elbow.rotation.x = THREE.MathUtils.lerp(-0.18, -0.78, crouchBlend) - 0.25 * attackBlend;
        rightArm.elbow.rotation.x = THREE.MathUtils.lerp(-0.18, -0.72, crouchBlend) - 0.25 * attackBlend;
      }

      // Signature pale-emerald eye glow
      eyeMat.emissiveIntensity = 2.5 + Math.sin(time * 3.1) * 0.35;
    },
  };
}

/**
 * Strictly 3 Horde Zombie Classes matching 03_zombie_class_lineup.jpg:
 * - 'normie': slouched everyday weathered sweater + torn jeans + asymmetric hanging arms
 * - 'crawler': NO LEGS AT ALL — torn dark coveralls ending at waist (y ~ 0.24), swift arm-pull crawl
 * - 'brute': towering broad-shouldered hulk in vivid orange hi-vis construction vest (#f97316) + reflective stripes
 */
export function createZombieMesh(zClass: ZombieClass): AnimatedRig {
  if (zClass === 'crawler') {
    return createLeglessCrawlerMesh();
  }

  const isBrute = zClass === 'brute';
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const scale = isBrute ? 1.36 : 0.98;
  const widthScale = isBrute ? 1.30 : 1.0;

  const skinMat = makeStdMat(isBrute ? 0x9aa391 : 0x879582, 0.76, 0.03);
  const eyeColor = isBrute ? 0xf97316 : 0x4ade80;
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 1.85,
    roughness: 0.22,
  });

  const torsoMat = makeStdMat(isBrute ? 0x939c8a : 0x8e7458, 0.86, 0.03); // muscular chest vs weathered knit sweater
  const pantsMat = makeStdMat(isBrute ? 0x354352 : 0x3d5573, 0.86, 0.04); // cargo pants vs worn blue jeans
  const shoeMat = makeStdMat(isBrute ? 0x563c26 : 0x36322e, 0.82, 0.06);

  const torso = new THREE.Group();
  torso.position.y = 0.94 * scale;
  root.add(torso);

  const chestW = 0.45 * widthScale;
  const chestH = 0.55 * scale;
  const chestD = (isBrute ? 0.38 : 0.25) * widthScale;

  const chest = new THREE.Mesh(new THREE.BoxGeometry(chestW, chestH, chestD), torsoMat);
  chest.position.y = chestH * 0.42;
  torso.add(chest);

  if (isBrute) {
    // Broad hulking upper shoulders + vivid torn orange hi-vis construction vest (#f97316)
    const shoulders = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 1.18, chestH * 0.34, chestD * 1.06),
      skinMat
    );
    shoulders.position.y = chestH * 0.78;
    torso.add(shoulders);

    const vestMat = makeStdMat(0xf97316, 0.54, 0.06, {
      emissive: 0x6b2806,
      emissiveIntensity: 0.38,
    });
    const stripeMat = makeStdMat(0xe2e8f0, 0.26, 0.5, {
      emissive: 0x94a3b8,
      emissiveIntensity: 0.42,
    });

    const vestL = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 0.38, chestH * 0.96, chestD + 0.05),
      vestMat
    );
    vestL.position.set(chestW * 0.33, chestH * 0.42, 0);
    const vestR = vestL.clone();
    vestR.position.x = -chestW * 0.33;
    const vestBack = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 1.06, chestH * 0.94, 0.09),
      vestMat
    );
    vestBack.position.set(0, chestH * 0.42, -chestD * 0.5);

    const stripe1 = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 1.10, 0.085, chestD + 0.065),
      stripeMat
    );
    stripe1.position.set(0, chestH * 0.22, 0);
    const stripe2 = stripe1.clone();
    stripe2.position.y = chestH * 0.54;
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 0.98, 0.09, chestD * 0.96),
      makeStdMat(0x2d241c, 0.8, 0.15)
    );
    belt.position.y = -0.04;
    torso.add(vestL, vestR, vestBack, stripe1, stripe2, belt);
  } else {
    // Normie torn knit sweater detail: tattered hem, collar, weathered patch
    const hem = new THREE.Mesh(
      new THREE.BoxGeometry(chestW + 0.03, 0.09, chestD + 0.03),
      makeStdMat(0x6e5741, 0.9, 0.02)
    );
    hem.position.y = 0.02;
    const tearPatch = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.02),
      makeStdMat(0x4c372c, 0.9, 0.02)
    );
    tearPatch.position.set(-0.08, chestH * 0.5, chestD * 0.5 + 0.01);
    torso.add(hem, tearPatch);
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, chestH + 0.02, 0.04);
  torso.add(head);

  const headSize = isBrute ? 0.31 : 0.24;
  const skull = new THREE.Mesh(
    new THREE.BoxGeometry(headSize, headSize * 1.12, headSize),
    skinMat
  );
  skull.position.y = headSize * 0.54;
  head.add(skull);

  if (isBrute) {
    // Heavy angry brow ridge & jaw
    const brow = new THREE.Mesh(
      new THREE.BoxGeometry(headSize * 1.04, 0.07, 0.09),
      makeStdMat(0x7c8675, 0.8, 0.03)
    );
    brow.position.set(0, headSize * 0.78, headSize * 0.44);
    head.add(brow);
  } else {
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(headSize + 0.025, 0.085, headSize + 0.025),
      makeStdMat(0x3e2f24, 0.9, 0.02)
    );
    hair.position.y = headSize * 1.08;
    head.add(hair);
  }

  const eyeGeo = new THREE.SphereGeometry(isBrute ? 0.03 : 0.023, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(headSize * 0.23, headSize * 0.64, headSize * 0.51);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-headSize * 0.23, headSize * 0.64, headSize * 0.51);
  head.add(eyeL, eyeR);

  // Articulated 2-segment Arms
  const armW = isBrute ? 0.26 : 0.13;
  const armLen = (isBrute ? 0.76 : 0.58) * scale;
  const armMat = isBrute ? skinMat : torsoMat;

  const makeArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (chestW * 0.5 + armW * 0.46), chestH * 0.84, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(armW, armLen * 0.52, armW), armMat);
    upper.position.y = -armLen * 0.25;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -armLen * 0.50;
    shoulder.add(elbow);

    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(armW * 0.9, armLen * 0.48, armW * 0.9),
      isBrute ? skinMat : torsoMat
    );
    lower.position.y = -armLen * 0.22;
    const fist = new THREE.Mesh(
      new THREE.BoxGeometry(armW * 0.86, armW * 0.78, armW * 0.86),
      skinMat
    );
    fist.position.y = -armLen * 0.48;
    elbow.add(lower, fist);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  torso.add(leftArm.shoulder, rightArm.shoulder);

  // Legs
  const legW = isBrute ? 0.23 : 0.155;
  const legH = 0.90 * scale;

  const makeLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (chestW * 0.29), legH, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(legW, legH * 0.52, legW * 1.05), pantsMat);
    thigh.position.y = -legH * 0.25;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(legW * 0.9, legH * 0.42, legW * 0.94), pantsMat);
    shin.position.y = -legH * 0.68;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(legW * 1.02, 0.14, legW * 1.55), shoeMat);
    foot.position.set(0, -legH + 0.07, 0.05);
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
      const rate = isBrute ? 5.0 : 5.8;
      if (moving) {
        walkPhase += dt * (rate + speed * 1.5);
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const bob = moving ? Math.abs(Math.cos(walkPhase)) * (isBrute ? 0.09 : 0.05) : 0;
      root.position.y = bob;

      if (isBrute) {
        torso.rotation.x = 0.20 + (state === 'attack' ? Math.sin(time * 9.5) * 0.36 : 0);
        torso.rotation.z = swing * 0.085;
        head.rotation.x = -0.12;
        leftLeg.rotation.x = swing * 0.56;
        rightLeg.rotation.x = -swing * 0.56;
        if (state === 'attack') {
          const smash = Math.sin(time * 9.5);
          leftArm.shoulder.rotation.x = -2.15 + smash * 1.08;
          rightArm.shoulder.rotation.x = -2.15 + smash * 1.08;
          leftArm.elbow.rotation.x = -0.4;
          rightArm.elbow.rotation.x = -0.4;
        } else {
          leftArm.shoulder.rotation.x = -swing * 0.55 - 0.18;
          rightArm.shoulder.rotation.x = swing * 0.55 - 0.18;
          leftArm.shoulder.rotation.z = 0.14;
          rightArm.shoulder.rotation.z = -0.14;
          leftArm.elbow.rotation.x = -0.35;
          rightArm.elbow.rotation.x = -0.35;
        }
      } else {
        // Normie slouched asymmetric shuffle matching 03_zombie_class_lineup.jpg
        torso.rotation.x = 0.26 + (moving ? 0.09 : 0);
        torso.rotation.z = 0.14 + Math.sin(walkPhase * 0.5 + time * 1.4) * 0.07;
        head.rotation.z = -0.26 + Math.sin(time * 2.0) * 0.08;
        leftLeg.rotation.x = swing * 0.58;
        rightLeg.rotation.x = -swing * 0.44;
        leftArm.shoulder.rotation.x = -0.92 + Math.sin(time * 2.6) * 0.14;
        rightArm.shoulder.rotation.x = -0.48 - swing * 0.28;
        leftArm.elbow.rotation.x = -0.32;
        rightArm.elbow.rotation.x = -0.22;
        if (state === 'attack') {
          const swipe = Math.sin(time * 13.5) * 0.68;
          leftArm.shoulder.rotation.x = -1.58 + swipe;
          rightArm.shoulder.rotation.x = -1.58 - swipe;
        }
      }
    },
  };
}

/**
 * CRITICAL: Legless Crawler — ZERO LEGS!
 * Infected human who lost their legs to explosions/raid trauma: dark maintenance coveralls
 * ending in a torn ragged waist/pelvis near ground height (y ~ 0.24), dragging swiftly
 * forward using expressive alternating 2-segment reaching arm-pull animations!
 */
function createLeglessCrawlerMesh(): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.position.y = 0.24;
  group.add(root);

  const coverallMat = makeStdMat(0x2e3e54, 0.84, 0.05);
  const tornEdgeMat = makeStdMat(0x1b2432, 0.92, 0.02);
  const skinMat = makeStdMat(0x88988a, 0.74, 0.03);
  const cyanAccentMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });

  // Low prone upper torso angled closely over rain-damp asphalt (total height ~0.50m)
  const torso = new THREE.Group();
  torso.rotation.x = 1.22;
  root.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.48, 0.23), coverallMat);
  chest.position.y = 0.16;
  torso.add(chest);

  // Subtle cyan collar reflective strip for instant tactical silhouette readability
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.055, 0.245), cyanAccentMat);
  stripe.position.y = 0.29;
  torso.add(stripe);

  // Torn ragged waist/pelvis stump with frayed dark cloth tatters — ZERO LEGS
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.20), tornEdgeMat);
  pelvis.position.y = -0.14;
  torso.add(pelvis);

  const tatterGeo = new THREE.BoxGeometry(0.08, 0.17, 0.04);
  for (let i = -1; i <= 1; i++) {
    const tatter = new THREE.Mesh(tatterGeo, coverallMat);
    tatter.position.set(i * 0.11, -0.25, i === 0 ? -0.04 : 0.04);
    tatter.rotation.z = i * 0.2;
    tatter.rotation.x = 0.28;
    torso.add(tatter);
  }

  // Head angled up looking ahead along +Z
  const head = new THREE.Group();
  head.position.set(0, 0.44, 0.04);
  head.rotation.x = -0.92;
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.25, 0.23), skinMat);
  skull.position.y = 0.11;
  head.add(skull);

  const eyeGeo = new THREE.SphereGeometry(0.024, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, cyanAccentMat);
  eyeL.position.set(0.055, 0.13, 0.118);
  const eyeR = new THREE.Mesh(eyeGeo, cyanAccentMat);
  eyeR.position.set(-0.055, 0.13, 0.118);
  head.add(eyeL, eyeR);

  // Expressive 2-segment reaching arms for swift dragging motion
  const makePullArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.27, 0.35, 0.02);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.33, 0.13), coverallMat);
    upper.position.y = -0.15;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.31;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.29, 0.11), skinMat);
    forearm.position.set(0, -0.14, 0.02);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.15), skinMat);
    hand.position.set(0, -0.30, 0.06);
    elbow.add(forearm, hand);

    return { shoulder, elbow };
  };
  const leftArm = makePullArm(1);
  const rightArm = makePullArm(-1);
  torso.add(leftArm.shoulder, rightArm.shoulder);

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
        leftArm.shoulder.rotation.x = -1.2;
        rightArm.shoulder.rotation.x = -1.0;
        return;
      }

      const moving = speed > 0.1;
      if (moving) {
        crawlPhase += dt * (9.2 + speed * 2.3);
      }

      const pullL = moving ? Math.sin(crawlPhase) : Math.sin(time * 2.2) * 0.14;
      const pullR = moving ? Math.sin(crawlPhase + Math.PI) : -Math.sin(time * 2.2) * 0.14;

      root.position.y = 0.24 + (moving ? Math.abs(Math.sin(crawlPhase)) * 0.05 : Math.sin(time * 2.4) * 0.012);
      torso.rotation.x = 1.22 + (moving ? Math.sin(crawlPhase * 2) * 0.07 : 0);
      torso.rotation.y = moving ? Math.cos(crawlPhase) * 0.22 : Math.sin(time * 1.8) * 0.06;

      // Expressive alternating arm reach & drag
      leftArm.shoulder.rotation.x = -2.02 - pullL * 0.72;
      rightArm.shoulder.rotation.x = -2.02 - pullR * 0.72;
      leftArm.shoulder.rotation.z = 0.28 + Math.max(0, pullL) * 0.18;
      rightArm.shoulder.rotation.z = -0.28 - Math.max(0, pullR) * 0.18;
      leftArm.elbow.rotation.x = -0.25 + Math.max(0, -pullL) * 0.65;
      rightArm.elbow.rotation.x = -0.25 + Math.max(0, -pullR) * 0.65;

      if (state === 'attack') {
        const lunge = Math.sin(time * 16);
        torso.rotation.x = 0.90;
        leftArm.shoulder.rotation.x = -2.35 + lunge * 0.6;
        rightArm.shoulder.rotation.x = -2.35 - lunge * 0.6;
      }

      head.rotation.y = Math.sin(time * 3.0) * 0.18;
    },
  };
}

/**
 * Human Defenders & Nemeses matching 01_scout_lighting_keyart.jpg.
 * CRITICAL: When `state === 'injured'`, human drops low to the ground crawling/limping
 * (blast-injured!) so Alpha Z can visually spot and bite them into a legless Crawler!
 */
export function createHumanMesh(archetype: HumanArchetype): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const skinMat = makeStdMat(0xdcb08e, 0.72, 0.02);
  const darkPants = makeStdMat(0x2c3645, 0.84, 0.06);
  const bootMat = makeStdMat(0x2d241d, 0.8, 0.1);
  const metalMat = makeStdMat(0x2c3642, 0.35, 0.72);

  const isTall = archetype === 'nemesis_mara' || archetype === 'nemesis_dale';
  const scale = isTall ? 1.08 : 1.0;

  const torso = new THREE.Group();
  torso.position.y = 0.94 * scale;
  root.add(torso);

  let jacketColor = 0x3b4c63;
  if (archetype === 'shotgunner') jacketColor = 0x222c3b;
  else if (archetype === 'sniper') jacketColor = 0x3c493e;
  else if (archetype === 'pyro') jacketColor = 0xd97706;
  else if (archetype === 'nemesis_dale') jacketColor = 0xa8976e;
  else if (archetype === 'nemesis_mara') jacketColor = 0x1e2c42;

  const jacketMat = makeStdMat(jacketColor, 0.8, 0.06);
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.46 * scale, 0.56 * scale, 0.28 * scale),
    jacketMat
  );
  chest.position.y = 0.24 * scale;
  torso.add(chest);

  if (archetype === 'guard') {
    const hiVis = makeStdMat(0xf97316, 0.56, 0.05);
    const stripe = makeStdMat(0xfde047, 0.35, 0.25, { emissive: 0x713f12, emissiveIntensity: 0.38 });
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.46, 0.31), hiVis);
    vest.position.y = 0.24;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.08, 0.325), stripe);
    band.position.y = 0.14;
    const bandTop = band.clone();
    bandTop.position.y = 0.34;
    torso.add(vest, band, bandTop);
  } else if (archetype === 'shotgunner') {
    const armorMat = makeStdMat(0x1a2230, 0.5, 0.28);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.34), armorMat);
    plate.position.y = 0.26;
    torso.add(plate);
  } else if (archetype === 'pyro') {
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
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.075, 0.03),
      makeStdMat(0xfacc15, 0.3, 0.7, { emissive: 0x854d0e, emissiveIntensity: 0.45 })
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
    const coatLower = new THREE.Mesh(
      new THREE.BoxGeometry(0.50, 0.44, 0.32),
      makeStdMat(0x162236, 0.78, 0.08)
    );
    coatLower.position.y = -0.20;
    const rankTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.51, 0.055, 0.31),
      makeStdMat(0xf59e0b, 0.35, 0.4, { emissive: 0x78350f, emissiveIntensity: 0.5 })
    );
    rankTrim.position.y = 0.40;
    torso.add(coatLower, rankTrim);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.55 * scale, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.25, 0.23), skinMat);
  skull.position.y = 0.13;
  head.add(skull);

  if (archetype === 'guard' || archetype === 'nemesis_dale') {
    const capColor = archetype === 'nemesis_dale' ? 0x7d6c4b : 0x263447;
    const capMat = makeStdMat(capColor, 0.85, 0.05);
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.10, 0.25), capMat);
    dome.position.y = 0.26;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.15), capMat);
    brim.position.set(0, 0.22, 0.16);
    head.add(dome, brim);
  } else if (archetype === 'shotgunner' || archetype === 'nemesis_mara' || archetype === 'sniper') {
    const helmetMat = makeStdMat(archetype === 'sniper' ? 0x334036 : 0x1a2434, 0.48, 0.25);
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.16, 0.28), helmetMat);
    helmet.position.y = 0.24;
    const visorColor = archetype === 'nemesis_mara' ? 0xf59e0b : 0x38bdf8;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.075, 0.06),
      new THREE.MeshStandardMaterial({
        color: visorColor,
        emissive: visorColor,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      })
    );
    visor.position.set(0, 0.16, 0.115);
    head.add(helmet, visor);
  } else if (archetype === 'pyro') {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.27, 0.27), makeStdMat(0x27272a, 0.7, 0.15));
    hood.position.y = 0.14;
    const goggles = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.07, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.15 })
    );
    goggles.position.set(0, 0.17, 0.125);
    head.add(hood, goggles);
  }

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

  const handEquip = new THREE.Group();
  handEquip.position.set(0, -0.54, 0.06);
  handEquip.rotation.x = Math.PI * 0.5;
  rightArm.add(handEquip);

  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xffbe55,
    emissive: 0xffbe55,
    emissiveIntensity: 2.9,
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
    setFlashlightColor(hex: number, intensity = 2.9) {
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

      if (state === 'injured') {
        root.position.y += (-0.64 - root.position.y) * Math.min(1, dt * 9);
        root.rotation.x += (1.16 - root.rotation.x) * Math.min(1, dt * 9);
        const crawlPulse = Math.sin(time * 5.2);
        torso.rotation.x = 0.08;
        torso.rotation.z = crawlPulse * 0.12;
        head.rotation.x = -0.85 + Math.sin(time * 3.8) * 0.1;
        head.rotation.y = Math.sin(time * 2.5) * 0.25;
        leftArm.rotation.x = -1.95 - crawlPulse * 0.45;
        rightArm.rotation.x = -1.95 + crawlPulse * 0.45;
        leftLeg.rotation.x = 0.22 + crawlPulse * 0.08;
        rightLeg.rotation.x = 0.34 - crawlPulse * 0.08;
        return;
      }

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
        rightArm.rotation.x = -1.32 + recoil;
        rightArm.rotation.y = Math.sin(time * 1.6) * 0.14;
        leftArm.rotation.x = swing * 0.45;
      } else {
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
 * Enterable Building Interior + Dissolving Roof Assembly:
 * - Warm hardwood/tile interior floor slab (y = 0.03)
 * - Hanging warm amber interior lamp + soft interior PointLight
 * - Detailed pitched suburban roof (shingles + clapboard gables + eaves + chimney)
 *   OR flat industrial corrugated roof (+ parapet + HVAC + skylight) that smoothly
 *   dissolves via `setRoofOpacity(0..1)` when Alpha Z enters or switches to Blueprint!
 */
export function createBuildingInteriorMesh(def: BuildingInteriorDef): BuildingInteriorHandle {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);

  const { w, d, wallHeight, roofStyle } = def;

  // Textured interior floor slab at y = 0.03
  const floorTex = createInteriorFloorTexture().clone();
  floorTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
  floorTex.needsUpdate = true;

  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.12, 0.06, d - 0.12),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  floorMesh.position.y = 0.03;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Warm interior hanging lamp fixture + soft warm amber PointLight
  const lampX = def.lampOffset?.x ?? 0;
  const lampZ = def.lampOffset?.z ?? 0;
  const lampY = Math.max(2.1, wallHeight - 0.45);

  const lampGroup = new THREE.Group();
  lampGroup.position.set(lampX, lampY, lampZ);

  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.18, 10, 1, true),
    makeStdMat(0x2d3a4b, 0.45, 0.65, { side: THREE.DoubleSide })
  );
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 8, 8),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xffbe55,
      emissiveIntensity: 3.0,
      roughness: 0.15,
    })
  );
  lampBulb.position.y = -0.07;

  const interiorLight = new THREE.PointLight(
    0xffbe55,
    6.2,
    Math.max(8, Math.hypot(w, d) * 0.95),
    1.5
  );
  interiorLight.position.y = -0.18;
  lampGroup.add(lampShade, lampBulb, interiorLight);
  group.add(lampGroup);

  // Detailed Dissolving Roof Assembly
  const roofGroup = new THREE.Group();
  roofGroup.position.y = wallHeight;
  group.add(roofGroup);

  const roofMaterials: THREE.MeshStandardMaterial[] = [];
  const registerRoofMat = (mat: THREE.MeshStandardMaterial) => {
    mat.transparent = true;
    mat.opacity = 1;
    mat.depthWrite = true;
    roofMaterials.push(mat);
    return mat;
  };

  const roofTex = createCorrugatedRoofTexture().clone();
  roofTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
  roofTex.needsUpdate = true;

  if (roofStyle === 'pitched') {
    const shingleMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x566478,
        roughness: 0.82,
        metalness: 0.15,
      })
    );
    const gableTex = createClapboardSidingTexture().clone();
    gableTex.repeat.set(Math.max(1, Math.min(w, d) / 2.8), 1);
    gableTex.needsUpdate = true;
    const gableMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: gableTex,
        color: 0x7b8ea3,
        roughness: 0.84,
      })
    );
    const trimMat = registerRoofMat(makeStdMat(0x3a4759, 0.78, 0.12));

    const ridgeAlongX = w >= d;
    const span = ridgeAlongX ? d : w;
    const length = ridgeAlongX ? w : d;
    const pitchH = Math.min(2.2, Math.max(1.15, span * 0.24));
    const overhang = 0.45;
    const halfSpan = span * 0.5 + overhang;
    const slopeLen = Math.hypot(halfSpan, pitchH);
    const slopeAngle = Math.atan2(pitchH, halfSpan);

    const roofRig = new THREE.Group();
    if (!ridgeAlongX) roofRig.rotation.y = Math.PI / 2;
    roofGroup.add(roofRig);

    // Two pitched shingled roof slopes with generous suburban eaves
    const slopeGeo = new THREE.BoxGeometry(length + overhang * 2, 0.14, slopeLen);
    const slopePos = new THREE.Mesh(slopeGeo, shingleMat);
    slopePos.position.set(0, pitchH * 0.5, halfSpan * 0.5);
    slopePos.rotation.x = slopeAngle;

    const slopeNeg = new THREE.Mesh(slopeGeo, shingleMat);
    slopeNeg.position.set(0, pitchH * 0.5, -halfSpan * 0.5);
    slopeNeg.rotation.x = -slopeAngle;

    // Ridge beam cap
    const ridgeCap = new THREE.Mesh(
      new THREE.BoxGeometry(length + overhang * 2 + 0.08, 0.16, 0.24),
      trimMat
    );
    ridgeCap.position.y = pitchH + 0.04;

    // Triangular clapboard gable end walls
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-span * 0.5, 0);
    gableShape.lineTo(span * 0.5, 0);
    gableShape.lineTo(0, pitchH);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.16, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);

    const gableL = new THREE.Mesh(gableGeo, gableMat);
    gableL.position.set(-length * 0.5, 0, 0);
    const gableR = new THREE.Mesh(gableGeo, gableMat);
    gableR.position.set(length * 0.5 - 0.16, 0, 0);

    // Brick chimney accent
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, pitchH * 0.85, 0.62),
      registerRoofMat(makeStdMat(0x6b4b43, 0.88, 0.05))
    );
    chimney.position.set(length * 0.24, pitchH * 0.85, -span * 0.18);

    roofRig.add(slopePos, slopeNeg, ridgeCap, gableL, gableR, chimney);
  } else {
    // Flat industrial corrugated roof + parapet coping + HVAC unit + skylight
    const metalRoofMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x627285,
        roughness: 0.68,
        metalness: 0.36,
      })
    );
    const parapetMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        color: 0x687687,
        roughness: 0.85,
      })
    );
    const propMat = registerRoofMat(makeStdMat(0x3a4859, 0.58, 0.45));

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.24), metalRoofMat);
    deck.position.y = 0.09;
    roofGroup.add(deck);

    // Parapet walls around perimeter
    const pH = 0.34;
    const pF = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, pH, 0.18), parapetMat);
    pF.position.set(0, pH * 0.5 + 0.06, d * 0.5 + 0.06);
    const pB = pF.clone();
    pB.position.z = -d * 0.5 - 0.06;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.18, pH, d + 0.32), parapetMat);
    pL.position.set(-w * 0.5 - 0.06, pH * 0.5 + 0.06, 0);
    const pR = pL.clone();
    pR.position.x = w * 0.5 + 0.06;
    roofGroup.add(pF, pB, pL, pR);

    // Rooftop HVAC + exhaust pipe + skylight frame (matching 02_heist_blueprint_view.jpg)
    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(1.6, w * 0.24), 0.62, Math.min(1.25, d * 0.22)),
      propMat
    );
    hvac.position.set(w * 0.22, 0.48, -d * 0.18);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 8), propMat);
    pipe.position.set(-w * 0.26, 0.52, d * 0.22);

    const skylight = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.0, w * 0.28), 0.16, Math.min(1.4, d * 0.22)),
      registerRoofMat(
        makeStdMat(0x283e57, 0.25, 0.4, { emissive: 0x3b2c14, emissiveIntensity: 0.45 })
      )
    );
    skylight.position.set(-w * 0.08, 0.24, -d * 0.05);

    roofGroup.add(hvac, pipe, skylight);
  }

  enableShadows(roofGroup, true, true);

  let currentOpacity = 1;

  return {
    id: def.id,
    group,
    setRoofOpacity(opacity: number) {
      const clamped = THREE.MathUtils.clamp(opacity, 0, 1);
      if (Math.abs(clamped - currentOpacity) < 0.005) return;
      currentOpacity = clamped;
      roofGroup.visible = clamped > 0.02;
      const writeDepth = clamped > 0.92;
      for (let i = 0; i < roofMaterials.length; i++) {
        const m = roofMaterials[i];
        m.opacity = clamped;
        m.depthWrite = writeDepth;
      }
      // Subtle lamp cord & shade remain visible cleanly; brighten interior warmth when roof opens
      interiorLight.intensity = 5.4 + (1 - clamped) * 3.2;
    },
  };
}

/**
 * Handcrafted stylized 3D modular obstacles for ALL 16 ObstacleDef['kind'] types
 * matching 01_scout_lighting_keyart.jpg & 02_heist_blueprint_view.jpg.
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
      const isInterior = Boolean(def.interiorOfBuildingId);
      const tex = (isInterior ? createClapboardSidingTexture() : createConcreteTexture()).clone();
      tex.repeat.set(Math.max(1, Math.max(w, d) / 2.6), Math.max(1, h / 2.4));
      tex.needsUpdate = true;

      const wallMat = new THREE.MeshStandardMaterial({
        map: tex,
        color: isInterior ? 0x8ea1b5 : 0xaab7c7,
        roughness: 0.82,
        metalness: 0.06,
      });
      const capMat = makeStdMat(0x4b5c70, 0.76, 0.12);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h * 0.5;
      group.add(body);

      const coping = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.12, d + 0.08), capMat);
      coping.position.y = h + 0.04;
      group.add(coping);

      if (!isInterior && Math.max(w, d) >= 3) {
        const isX = w >= d;
        const pilGeo = new THREE.BoxGeometry(isX ? 0.28 : w + 0.14, h + 0.06, isX ? d + 0.14 : 0.28);
        const p1 = new THREE.Mesh(pilGeo, capMat);
        p1.position.set(isX ? -w * 0.5 + 0.16 : 0, h * 0.5, isX ? 0 : -d * 0.5 + 0.16);
        const p2 = p1.clone();
        if (isX) p2.position.x = w * 0.5 - 0.16;
        else p2.position.z = d * 0.5 - 0.16;
        group.add(p1, p2);
      }
      break;
    }

    case 'wall_wood_weak': {
      // Matches 01_scout_lighting_keyart.jpg & 02_heist_blueprint_view.jpg:
      // Jagged weathered planks + angled braces + corrugated rust patch + sandbag & barrel base!
      const woodTex = createWoodPlankTexture().clone();
      woodTex.repeat.set(Math.max(1, Math.max(w, d) / 2), Math.max(1, h / 2));
      woodTex.needsUpdate = true;

      const plankMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xd4a97a,
        roughness: 0.86,
        metalness: 0.03,
      });
      const braceMat = makeStdMat(0x5e422b, 0.88, 0.03);
      const sandbagMat = makeStdMat(0x8a7d65, 0.92, 0.02);
      const barrelMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x8a5b46,
        roughness: 0.72,
        metalness: 0.35,
      });

      const intactGroup = new THREE.Group();
      const brokenGroup = new THREE.Group();
      brokenGroup.visible = false;
      group.add(intactGroup, brokenGroup);

      const isX = w >= d;
      const span = Math.max(w, d);
      const thick = Math.max(0.14, Math.min(w, d) * 0.75);
      const plankCount = Math.max(5, Math.min(14, Math.round(span * 2.4)));
      const pSpan = span / plankCount;

      const rig = new THREE.Group();
      if (!isX) rig.rotation.y = Math.PI / 2;
      intactGroup.add(rig);

      for (let i = 0; i < plankCount; i++) {
        const isNotch = i === Math.floor(plankCount * 0.5);
        const jitter = ((i * 37) % 11) * 0.018;
        const pH = h * (isNotch ? 0.74 : 0.90 + jitter);
        const plank = new THREE.Mesh(
          new THREE.BoxGeometry(pSpan * 0.91, pH, thick),
          plankMat
        );
        plank.position.set(-span * 0.5 + pSpan * (i + 0.5), pH * 0.5, ((i % 2) - 0.5) * 0.035);
        plank.rotation.z = isNotch ? 0.09 : ((i % 3) - 1) * 0.03;
        rig.add(plank);
      }

      // Angled cross-braces & weathered sheet metal patch
      const brace1 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.96, 0.17, thick + 0.08), braceMat);
      brace1.position.set(0, h * 0.30, 0);
      const brace2 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.88, 0.16, thick + 0.08), braceMat);
      brace2.position.set(0, h * 0.70, 0);
      brace2.rotation.z = -0.09;
      rig.add(brace1, brace2);

      // Stacked sandbags & rusted drum accent at barricade base (from 01_scout_lighting_keyart.jpg)
      if (span >= 2.2) {
        const bagGeo = new THREE.BoxGeometry(0.48, 0.17, 0.28);
        for (let b = 0; b < 3; b++) {
          const bag = new THREE.Mesh(bagGeo, sandbagMat);
          bag.position.set(-span * 0.32 + b * 0.34, 0.09 + (b === 1 ? 0.15 : 0), thick * 0.75 + 0.14);
          bag.rotation.y = (b - 1) * 0.12;
          rig.add(bag);
        }
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 10), barrelMat);
        drum.position.set(span * 0.34, 0.36, thick * 0.7 + 0.22);
        rig.add(drum);
      }

      // Destroyed splintered debris
      for (let i = 0; i < 7; i++) {
        const rubble = new THREE.Mesh(
          new THREE.BoxGeometry(0.24 + (i % 3) * 0.18, 0.08, 0.55 + (i % 2) * 0.3),
          plankMat
        );
        rubble.position.set(-w * 0.35 + (i / 6) * w * 0.7, 0.05, ((i % 3) - 1) * 0.35);
        rubble.rotation.y = i * 1.15;
        rubble.rotation.z = 0.09;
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
      chainTex.repeat.set(Math.max(1, span * 1.15), Math.max(1, h * 0.92));
      chainTex.needsUpdate = true;

      const meshMat = new THREE.MeshStandardMaterial({
        map: chainTex,
        transparent: true,
        alphaTest: 0.18,
        side: THREE.DoubleSide,
        roughness: 0.42,
        metalness: 0.68,
      });
      const postMat = makeStdMat(0x5b6c80, 0.40, 0.72);
      const barbMat = makeStdMat(0xb0c4da, 0.32, 0.82);

      const isAlongX = w >= d;
      const panelGeo = isAlongX ? new THREE.PlaneGeometry(w, h) : new THREE.PlaneGeometry(d, h);
      const panel = new THREE.Mesh(panelGeo, meshMat);
      panel.position.y = h * 0.5;
      if (!isAlongX) panel.rotation.y = Math.PI / 2;
      panel.castShadow = false;
      group.add(panel);

      const postCount = Math.max(2, Math.ceil(span / 2.5) + 1);
      const postGeo = new THREE.CylinderGeometry(0.055, 0.055, h + 0.22, 6);
      for (let i = 0; i < postCount; i++) {
        const t = i / (postCount - 1) - 0.5;
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(isAlongX ? t * w : 0, (h + 0.22) * 0.5, isAlongX ? 0 : t * d);
        group.add(post);

        // Y-shaped angled barbed-wire brackets
        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.04), postMat);
          arm.position.set(post.position.x, h + 0.22, post.position.z);
          if (isAlongX) arm.rotation.x = side * 0.52;
          else arm.rotation.z = side * 0.52;
          group.add(arm);
        }
      }

      const topRail = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? w : 0.07, 0.065, isAlongX ? 0.07 : d),
        postMat
      );
      topRail.position.y = h;
      group.add(topRail);

      const coilCount = Math.max(4, Math.floor(span * 1.6));
      const coilGeo = new THREE.TorusGeometry(0.16, 0.015, 5, 10);
      for (let i = 0; i < coilCount; i++) {
        const t = (i + 0.5) / coilCount - 0.5;
        const coil = new THREE.Mesh(coilGeo, barbMat);
        coil.position.set(isAlongX ? t * w : 0, h + 0.28, isAlongX ? 0 : t * d);
        coil.rotation.y = isAlongX ? 0.42 : Math.PI / 2 + 0.42;
        group.add(coil);
      }
      break;
    }

    case 'gate': {
      // Tall iron-bar security gate + detailed security guard booth matching 01 & 02!
      const frameMat = makeStdMat(0x3a495c, 0.42, 0.68);
      const barMat = makeStdMat(0x52657c, 0.38, 0.74);
      const boothMat = new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        color: 0x45586e,
        roughness: 0.72,
        metalness: 0.2,
      });
      const beaconMat = new THREE.MeshStandardMaterial({
        color: def.locked ? 0x38bdf8 : 0x4ade80,
        emissive: def.locked ? 0x38bdf8 : 0x4ade80,
        emissiveIntensity: 2.3,
        roughness: 0.18,
      });

      const isAlongX = w >= d;
      const span = Math.max(w, d);

      const postGeo = new THREE.BoxGeometry(0.24, h + 0.26, 0.24);
      const pLeft = new THREE.Mesh(postGeo, frameMat);
      pLeft.position.set(isAlongX ? -w * 0.5 : 0, (h + 0.26) * 0.5, isAlongX ? 0 : -d * 0.5);
      const pRight = new THREE.Mesh(postGeo, frameMat);
      pRight.position.set(isAlongX ? w * 0.5 : 0, (h + 0.26) * 0.5, isAlongX ? 0 : d * 0.5);
      group.add(pLeft, pRight);

      const gateLeaf = new THREE.Group();
      group.add(gateLeaf);

      const leafTop = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? w * 0.94 : 0.11, 0.11, isAlongX ? 0.11 : d * 0.94),
        frameMat
      );
      leafTop.position.y = h - 0.1;
      const leafMid = leafTop.clone();
      leafMid.position.y = h * 0.5;
      const leafBot = leafTop.clone();
      leafBot.position.y = 0.18;
      gateLeaf.add(leafTop, leafMid, leafBot);

      const barCount = Math.max(6, Math.floor(span * 3.4));
      const barGeo = new THREE.BoxGeometry(0.048, h - 0.18, 0.048);
      for (let i = 0; i < barCount; i++) {
        const t = i / (barCount - 1) - 0.5;
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set(isAlongX ? t * w * 0.9 : 0, h * 0.5 + 0.04, isAlongX ? 0 : t * d * 0.9);
        gateLeaf.add(bar);
      }

      // Detailed Guard Booth with overhanging cap, glowing interior window, and cyan beacon
      const booth = new THREE.Group();
      booth.position.set(
        isAlongX ? w * 0.5 + 0.62 : 0.62,
        0,
        isAlongX ? 0.25 : d * 0.5 + 0.62
      );
      const boothH = Math.min(2.45, h + 0.25);
      const boothBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, boothH, 1.05), boothMat);
      boothBody.position.y = boothH * 0.5;
      const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 1.32), frameMat);
      boothRoof.position.y = boothH + 0.08;
      const boothWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.68, 1.09),
        new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          emissive: 0x0ea5e9,
          emissiveIntensity: 1.15,
          roughness: 0.18,
        })
      );
      boothWindow.position.y = boothH * 0.68;
      const boothWindowSide = new THREE.Mesh(
        new THREE.BoxGeometry(1.09, 0.68, 0.86),
        boothWindow.material
      );
      boothWindowSide.position.y = boothH * 0.68;
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.18, 8), beaconMat);
      beacon.position.y = boothH + 0.25;
      booth.add(boothBody, boothRoof, boothWindow, boothWindowSide, beacon);
      group.add(booth);

      let slideRaf = 0;
      let currentSlide = def.locked ? 0 : 1;
      const applySlide = (val: number) => {
        const offset = val * span * 0.88;
        if (isAlongX) gateLeaf.position.x = -offset;
        else gateLeaf.position.z = -offset;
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
          if (p < 1) slideRaf = requestAnimationFrame(step);
          else slideRaf = 0;
        };
        slideRaf = requestAnimationFrame(step);
      };
      break;
    }

    case 'vent': {
      const ductMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x56687c,
        roughness: 0.52,
        metalness: 0.56,
      });
      const interiorMat = makeStdMat(0x0c1320, 0.95, 0.0);
      const cyanGlowMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 2.1,
        roughness: 0.2,
      });

      const ventH = Math.max(0.76, Math.min(1.15, h));
      const outer = new THREE.Mesh(new THREE.BoxGeometry(w, ventH, d), ductMat);
      outer.position.y = ventH * 0.5;
      group.add(outer);

      const opening = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.76, ventH * 0.68, d + 0.05),
        interiorMat
      );
      opening.position.y = ventH * 0.36;
      group.add(opening);

      for (let i = 0; i < 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.04, 0.05), ductMat);
        slat.position.set(0, ventH * 0.56 + i * 0.09, d * 0.5 + 0.04);
        slat.rotation.z = (i - 1) * 0.09;
        group.add(slat);
      }

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.90, 0.065, d + 0.09), cyanGlowMat);
      topBar.position.y = ventH * 0.74;
      const sideGeo = new THREE.BoxGeometry(0.065, ventH * 0.74, d + 0.09);
      const leftBar = new THREE.Mesh(sideGeo, cyanGlowMat);
      leftBar.position.set(-w * 0.42, ventH * 0.37, 0);
      const rightBar = leftBar.clone();
      rightBar.position.x = w * 0.42;
      group.add(topBar, leftBar, rightBar);
      break;
    }

    case 'hedge': {
      // Lush multi-clustered irregular dark-emerald stylized bush (matches 01_scout_lighting_keyart.jpg)
      const folTex = createFoliageTexture();
      const leafMats = [
        new THREE.MeshStandardMaterial({ map: folTex, color: 0x457356, roughness: 0.84 }),
        new THREE.MeshStandardMaterial({ map: folTex, color: 0x386147, roughness: 0.86 }),
        new THREE.MeshStandardMaterial({ map: folTex, color: 0x568a68, roughness: 0.80 }),
      ];

      // Organic overlapping foliage cluster puffs — ZERO flat rectangular box!
      const countX = Math.max(3, Math.round(w * 1.45));
      const countZ = Math.max(2, Math.round(d * 1.45));
      const baseR = Math.min(0.68, Math.max(0.36, Math.min(w, d) * 0.46));
      const puffGeo = new THREE.IcosahedronGeometry(baseR, 1);

      for (let ix = 0; ix < countX; ix++) {
        for (let iz = 0; iz < countZ; iz++) {
          const seed = ix * 31 + iz * 17 + Math.round(def.x * 7 + def.z * 13);
          const jx = ((seed % 7) - 3) * 0.045;
          const jz = (((seed * 3) % 7) - 3) * 0.045;
          const tx = countX === 1 ? 0 : (ix / (countX - 1) - 0.5) * (w * 0.82) + jx;
          const tz = countZ === 1 ? 0 : (iz / (countZ - 1) - 0.5) * (d * 0.82) + jz;

          // Lower dense shrub base puff
          const lowPuff = new THREE.Mesh(puffGeo, leafMats[(ix + iz) % 2]);
          lowPuff.position.set(tx, h * 0.36, tz);
          lowPuff.scale.set(1.18, Math.max(0.75, (h * 0.55) / baseR), 1.15);
          lowPuff.rotation.set((seed % 5) * 0.25, seed * 0.7, 0);
          group.add(lowPuff);

          // Upper moonlit leafy crown puff
          const topPuff = new THREE.Mesh(puffGeo, leafMats[(ix + iz + 1) % 3]);
          topPuff.position.set(tx + jx * 0.7, h * 0.72 + ((seed % 5) - 2) * 0.04, tz + jz * 0.7);
          topPuff.scale.set(0.96, Math.max(0.62, (h * 0.42) / baseR), 0.96);
          topPuff.rotation.set(seed * 0.5, (seed % 9) * 0.4, 0);
          group.add(topPuff);
        }
      }
      break;
    }

    case 'dumpster': {
      // Matches 01_scout_lighting_keyart.jpg: rusted dark-teal steel, slanted black lids, side channels, casters!
      const steelTex = createRustedSteelTexture();
      const steelMat = new THREE.MeshStandardMaterial({
        map: steelTex,
        color: 0x62808b,
        roughness: 0.62,
        metalness: 0.38,
      });
      const ribMat = makeStdMat(0x2b3e47, 0.58, 0.48);
      const lidMat = makeStdMat(0x1b212a, 0.68, 0.16);

      const tub = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.80, d), steelMat);
      tub.position.y = h * 0.48;
      group.add(tub);

      // Horizontal structural rim + side forklift pockets
      const topRim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.09, d + 0.08), ribMat);
      topRim.position.y = h * 0.86;
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h * 0.18, d * 0.36), ribMat);
      pocket.position.set(0, h * 0.52, 0);
      const vertRibL = new THREE.Mesh(new THREE.BoxGeometry(0.08, h * 0.78, d + 0.06), ribMat);
      vertRibL.position.set(-w * 0.28, h * 0.48, 0);
      const vertRibR = vertRibL.clone();
      vertRibR.position.x = w * 0.28;
      group.add(topRim, pocket, vertRibL, vertRibR);

      // Slanted ribbed black hinged lids
      const lidL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.11, d + 0.10), lidMat);
      lidL.position.set(-w * 0.25, h * 0.94, 0);
      lidL.rotation.x = 0.10;
      const lidR = lidL.clone();
      lidR.position.x = w * 0.25;
      lidR.rotation.x = 0.15;
      group.add(lidL, lidR);

      // 4 sturdy steel casters
      const wheelGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.075, 8);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, lidMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx * (w * 0.41), 0.085, sz * (d * 0.39));
          group.add(wheel);
        }
      }
      break;
    }

    case 'crate': {
      const woodTex = createWoodPlankTexture();
      const crateMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xc2996d,
        roughness: 0.84,
      });
      const frameMat = makeStdMat(0x6b4e33, 0.88, 0.04);

      const intact = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.94, d * 0.94), crateMat);
      box.position.y = h * 0.5;
      intact.add(box);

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
      // Suburban clapboard siding + corrugated/shingled overhanging roof + framed warm windows
      const sidingTex = createClapboardSidingTexture().clone();
      sidingTex.repeat.set(Math.max(1, w / 3.0), Math.max(1, h / 2.8));
      sidingTex.needsUpdate = true;

      const roofTex = createCorrugatedRoofTexture().clone();
      roofTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
      roofTex.needsUpdate = true;

      const facadeMat = new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: 0x8ea2b8,
        roughness: 0.82,
        metalness: 0.04,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x526175,
        roughness: 0.78,
        metalness: 0.2,
      });
      const trimMat = makeStdMat(0x2c394b, 0.76, 0.14);
      const litWinMat = new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.22,
      });
      const darkWinMat = makeStdMat(0x1a2638, 0.28, 0.35);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
      body.position.y = h * 0.5;
      group.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.44, 0.26, d + 0.44), roofMat);
      roof.position.y = h + 0.13;
      group.add(roof);

      if (w >= 3 && d >= 3) {
        const hvac = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(1.4, w * 0.25), 0.55, Math.min(1.1, d * 0.22)),
          trimMat
        );
        hvac.position.set(w * 0.2, h + 0.50, -d * 0.18);
        group.add(hvac);
      }

      const winCount = Math.max(1, Math.min(4, Math.floor(w / 2.2)));
      for (let i = 0; i < winCount; i++) {
        const wx = winCount === 1 ? 0 : (i / (winCount - 1) - 0.5) * (w - 1.4);
        const mat = i % 2 === 0 ? litWinMat : darkWinMat;
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.08, 0.10), trimMat);
        winFrame.position.set(wx, Math.min(h - 1.1, h * 0.56), d * 0.5 + 0.01);
        const winGlass = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.94, 0.12), mat);
        winGlass.position.copy(winFrame.position);
        const winBack = winGlass.clone();
        winBack.position.z = -d * 0.5 - 0.02;
        group.add(winFrame, winGlass, winBack);
      }
      break;
    }

    case 'watchtower': {
      // Matches 01_scout_lighting_keyart.jpg & 02_heist_blueprint_view.jpg!
      const woodTex = createWoodPlankTexture();
      const timberMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xac8762,
        roughness: 0.85,
      });
      const darkWoodMat = makeStdMat(0x5c432c, 0.88, 0.04);
      const roofMat = new THREE.MeshStandardMaterial({
        map: createCorrugatedRoofTexture(),
        color: 0x525e6e,
        roughness: 0.78,
        metalness: 0.2,
      });

      const towerH = Math.max(3.8, h);
      const deckY = towerH * 0.62;
      const bw = Math.max(2.1, w);
      const bd = Math.max(2.1, d);

      // 4 angled timber stilts slightly wider at base
      const stiltGeo = new THREE.BoxGeometry(0.19, towerH, 0.19);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const stilt = new THREE.Mesh(stiltGeo, darkWoodMat);
          stilt.position.set(sx * (bw * 0.44), towerH * 0.5, sz * (bd * 0.44));
          stilt.rotation.z = sx * 0.035;
          stilt.rotation.x = -sz * 0.035;
          group.add(stilt);
        }
      }

      // Cross-braces on all 4 sides under deck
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

      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.24, 0.19, bd + 0.24), timberMat);
      deck.position.y = deckY;
      group.add(deck);

      // Uneven vertical plank parapet
      const wallH = 0.96;
      const paraFront = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.18, wallH, 0.13), timberMat);
      paraFront.position.set(0, deckY + wallH * 0.5, bd * 0.48);
      const paraBack = paraFront.clone();
      paraBack.position.z = -bd * 0.48;
      const paraLeft = new THREE.Mesh(new THREE.BoxGeometry(0.13, wallH, bd + 0.18), timberMat);
      paraLeft.position.set(-bw * 0.48, deckY + wallH * 0.5, 0);
      const paraRight = paraLeft.clone();
      paraRight.position.x = bw * 0.48;
      group.add(paraFront, paraBack, paraLeft, paraRight);

      // Pitched cap roof with overhang
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(bw, bd) * 0.92, 1.02, 4),
        roofMat
      );
      roof.position.y = towerH + 0.45;
      roof.rotation.y = Math.PI / 4;
      group.add(roof);

      // Rotating warm golden-amber floodlight head on spotlightPivot
      const spotlightPivot = new THREE.Object3D();
      spotlightPivot.position.set(0, deckY + 1.25, 0);
      group.add(spotlightPivot);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.28, 0.30),
        makeStdMat(0x232d3b, 0.4, 0.72)
      );
      housing.position.set(0, 0, bd * 0.44);
      const lampLens = new THREE.Mesh(
        new THREE.BoxGeometry(0.30, 0.20, 0.04),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xffbe55,
          emissiveIntensity: 3.4,
          roughness: 0.12,
        })
      );
      lampLens.position.set(0, 0, bd * 0.44 + 0.16);
      spotlightPivot.add(housing, lampLens);

      handle.spotlightPivot = spotlightPivot;
      break;
    }

    case 'generator': {
      const yellowMat = makeStdMat(0xeab308, 0.50, 0.34);
      const steelMat = makeStdMat(0x3a4a5e, 0.46, 0.64);
      const grilleMat = makeStdMat(0x161f2e, 0.72, 0.4);
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x4ade80,
        emissiveIntensity: 2.8,
        roughness: 0.18,
      });

      const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.16, d + 0.12), steelMat);
      base.position.y = 0.08;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.84, d), yellowMat);
      body.position.y = h * 0.42 + 0.14;
      const vent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, h * 0.45, d + 0.04), grilleMat);
      vent.position.y = h * 0.52;
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.45, 8), steelMat);
      exhaust.position.set(w * 0.32, h + 0.16, -d * 0.25);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), ledMat);
      led.position.set(-w * 0.28, h + 0.09, d * 0.25);

      group.add(base, body, vent, exhaust, led);

      handle.setGeneratorActive = (active: boolean) => {
        const col = active ? 0x4ade80 : 0xef4444;
        ledMat.color.setHex(col);
        ledMat.emissive.setHex(col);
        ledMat.emissiveIntensity = active ? 2.8 : 0.75;
      };
      break;
    }

    case 'propane': {
      const redMat = makeStdMat(0xe11d48, 0.38, 0.34, {
        emissive: 0x5c0d1b,
        emissiveIntensity: 0.38,
      });
      const stripeMat = makeStdMat(0xfacc15, 0.42, 0.15);
      const brassMat = makeStdMat(0xc26d18, 0.35, 0.75);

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
        new THREE.CylinderGeometry(radius + 0.016, radius + 0.016, 0.15, 12),
        stripeMat
      );
      band.position.y = cylH * 0.58;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 8), brassMat);
      valve.position.y = cylH + radius + 0.06;
      intact.add(cyl, dome, band, valve);

      const scorch = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.6, radius * 1.8, 0.04, 12),
        makeStdMat(0x13171f, 0.96, 0.0)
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
      const bodyMat = makeStdMat(0x455c75, 0.42, 0.36);
      const cabinGlass = makeStdMat(0x162234, 0.18, 0.55);
      const tireMat = makeStdMat(0x171b22, 0.88, 0.05);
      const bumperMat = makeStdMat(0x52647a, 0.45, 0.65);
      const headLightMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xffbe55,
        emissiveIntensity: 0.9,
        roughness: 0.18,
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

    case 'desk': {
      // Interior office/security desk with wood desktop, steel drawers, glowing screen & papers
      const deskWood = new THREE.MeshStandardMaterial({
        map: createWoodPlankTexture(),
        color: 0x9e7550,
        roughness: 0.74,
      });
      const metalDrawer = makeStdMat(0x364557, 0.52, 0.55);
      const paperMat = makeStdMat(0xe2d9c5, 0.9, 0.02);
      const screenMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      });

      const deskH = Math.max(0.75, Math.min(1.05, h));
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), deskWood);
      top.position.y = deskH - 0.04;
      const drawerL = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.28, deskH - 0.1, d * 0.88),
        metalDrawer
      );
      drawerL.position.set(-w * 0.34, (deskH - 0.1) * 0.5, 0);
      const drawerR = drawerL.clone();
      drawerR.position.x = w * 0.34;
      const modPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, deskH * 0.65, 0.06), metalDrawer);
      modPanel.position.set(0, deskH * 0.52, -d * 0.36);

      // Desktop monitor & intel sheets
      const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.06), makeStdMat(0x1f2937, 0.45, 0.5));
      monitor.position.set(-w * 0.14, deskH + 0.18, -d * 0.16);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.07), screenMat);
      screen.position.copy(monitor.position);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.015, 0.24), paperMat);
      sheet.position.set(w * 0.2, deskH + 0.01, d * 0.12);
      sheet.rotation.y = 0.22;

      group.add(top, drawerL, drawerR, modPanel, monitor, screen, sheet);
      break;
    }

    case 'locker': {
      // Industrial steel security lockers with louvered vents & rusted patina
      const lockerMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x5d7488,
        roughness: 0.56,
        metalness: 0.48,
      });
      const slotMat = makeStdMat(0x161f2b, 0.85, 0.3);
      const handleMat = makeStdMat(0xcbd5e1, 0.3, 0.8);

      const lockerH = Math.max(1.75, h);
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, lockerH, d), lockerMat);
      cabinet.position.y = lockerH * 0.5;
      group.add(cabinet);

      const bayCount = Math.max(2, Math.min(4, Math.round(w / 0.62)));
      const bayW = w / bayCount;
      for (let i = 0; i < bayCount; i++) {
        const bx = -w * 0.5 + bayW * (i + 0.5);
        // Door seam
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.025, lockerH - 0.1, d + 0.02), slotMat);
        seam.position.set(bx - bayW * 0.48, lockerH * 0.5, 0);
        // Upper louver vents
        const louver = new THREE.Mesh(new THREE.BoxGeometry(bayW * 0.62, 0.16, d + 0.03), slotMat);
        louver.position.set(bx, lockerH * 0.82, 0);
        // Handle latch
        const latch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, d + 0.05), handleMat);
        latch.position.set(bx + bayW * 0.32, lockerH * 0.52, 0);
        group.add(seam, louver, latch);
      }
      break;
    }

    case 'supply_cache': {
      // Tactical scavenger supply crate with glowing emerald loot core (#4ade80)!
      const caseMat = makeStdMat(0x3a4a38, 0.65, 0.28);
      const trimMat = makeStdMat(0x1f2937, 0.48, 0.62);
      const lootGlowMat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x22c55e,
        emissiveIntensity: 2.6,
        roughness: 0.18,
      });

      const cacheH = Math.max(0.7, h);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, cacheH * 0.72, d), caseMat);
      base.position.y = cacheH * 0.36;

      const lid = new THREE.Group();
      lid.position.set(0, cacheH * 0.72, -d * 0.46);
      const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, cacheH * 0.24, d + 0.05), trimMat);
      lidMesh.position.set(0, cacheH * 0.12, d * 0.46);
      lid.add(lidMesh);

      // Glowing emerald loot seam & beacon strip
      const glowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.07, 0.09, d + 0.07),
        lootGlowMat
      );
      glowStrip.position.y = cacheH * 0.70;

      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.12, 8), lootGlowMat);
      beacon.position.set(0, cacheH + 0.04, 0);

      // Subtle emerald pool light around unlooted supply caches
      const cacheLight = new THREE.PointLight(0x4ade80, 2.8, 5.0, 1.8);
      cacheLight.position.set(0, cacheH + 0.4, 0);

      group.add(base, lid, glowStrip, beacon, cacheLight);

      handle.setDestroyed = () => {
        // Visually pops lid open and dims loot glow once scavenged!
        lid.rotation.x = -1.35;
        lootGlowMat.emissiveIntensity = 0.08;
        lootGlowMat.color.setHex(0x334155);
        beacon.visible = false;
        cacheLight.intensity = 0;
        setHighlighted(null);
      };
      break;
    }
  }

  enableShadows(group);
  return handle;
}
