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
  createConcreteNormalMap,
  createConcreteTexture,
  createCorrugatedRoofTexture,
  createFoliageTexture,
  createInteriorFloorTexture,
  createRustedSteelTexture,
  createToonGradientMap,
  createWoodPlankTexture,
} from './textures';
import {
  createBespokeAlphaZRig,
  createBespokeHumanRig,
  createBespokeZombieRig,
} from './characterArt';

export type RigAnimState =
  | 'idle'
  | 'crouch'
  | 'move'
  | 'sprint'
  | 'dive'
  | 'climb'
  | 'attack'
  | 'injured'
  | 'dead'
  | 'warm_hands'
  | 'jump'
  | 'infected'
  | 'aim';

export interface AnimatedRig {
  group: THREE.Group;
  update(dt: number, speed: number, state: RigAnimState, time: number): void;
  setWeapon?(weapon: WeaponId): void;
  setFlashlightColor?(hex: number, intensity?: number): void;
  flashlightOrigin?: THREE.Object3D;
  setHighlighted?(colorHex: number | null): void;
  setHealthBar?(ratio: number, visible: boolean): void;
  setCosmetic?(cosmeticId: string): void;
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

export interface BiteReticleHandle {
  group: THREE.Group;
  update(dt: number, pos: THREE.Vector3, isStealth: boolean, visible: boolean): void;
}

const OUTLINE_VERT = /* glsl */ `
  uniform float uThickness;
  void main() {
    vec3 displaced = position + normal * uThickness;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  void main() {
    gl_FragColor = vec4(uColor, 1.0);
  }
`;

const outlineMatCache = new Map<string, THREE.ShaderMaterial>();

function getOutlineMaterial(thickness: number, colorHex: number): THREE.ShaderMaterial {
  const key = `${thickness.toFixed(4)}_${colorHex}`;
  const cached = outlineMatCache.get(key);
  if (cached) return cached;
  const mat = new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(colorHex) },
    },
    side: THREE.BackSide,
    depthWrite: true,
  });
  outlineMatCache.set(key, mat);
  return mat;
}

/**
 * Adds a crisp inverted-hull stylized ink silhouette outline (Tunic / Risk of Rain 2 / Borderlands feel)
 * via vertex-normal extrusion so capsules, spheres, and tapered limbs get a uniform outline with zero distortion.
 */
export function addStylizedOutline(
  mesh: THREE.Mesh,
  thickness = 0.018,
  colorHex = 0x0d1524
): THREE.Mesh {
  const shell = new THREE.Mesh(mesh.geometry, getOutlineMaterial(thickness, colorHex));
  shell.name = '__no_outline__';
  shell.castShadow = false;
  shell.receiveShadow = false;
  mesh.add(shell);
  return shell;
}

function addOutlinesToCharacter(root: THREE.Object3D, thickness = 0.018): void {
  const targets: THREE.Mesh[] = [];
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh &&
      child.name !== '__no_outline__' &&
      child.name !== '__hp_bar__'
    ) {
      targets.push(child);
    }
  });
  for (const m of targets) {
    addStylizedOutline(m, thickness, 0x0d1524);
  }
}

function makeToonMat(
  color: number,
  extra?: Partial<THREE.MeshToonMaterialParameters>
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: createToonGradientMap(),
    ...extra,
  });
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
    if (
      child instanceof THREE.Mesh &&
      child.name !== '__no_outline__' &&
      child.name !== '__hp_bar__'
    ) {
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
        child.name !== '__hp_bar__' &&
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

/**
 * Clean slim floating world-space health bar above alerted/wounded characters.
 * Readable from both 3rd-person scout & top-down Blueprint cameras.
 */
function attachHealthBar(
  group: THREE.Group,
  heightY: number
): (ratio: number, visible: boolean) => void {
  const barWidth = 0.86;
  const barHeight = 0.11;

  const holder = new THREE.Group();
  holder.position.set(0, heightY, 0);
  holder.visible = false;
  group.add(holder);

  // Subtle dark bordered backing
  const bgMat = new THREE.MeshBasicMaterial({
    color: 0x0b1220,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthTest: false,
  });
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(barWidth + 0.08, barHeight + 0.06), bgMat);
  bg.name = '__hp_bar__';
  bg.renderOrder = 20;

  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    side: THREE.DoubleSide,
    depthTest: false,
  });
  const fillGeo = new THREE.PlaneGeometry(barWidth, barHeight);
  fillGeo.translate(barWidth * 0.5, 0, 0);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.name = '__hp_bar__';
  fill.position.set(-barWidth * 0.5, 0, 0.005);
  fill.renderOrder = 21;

  // Dual crossed planes angled slightly upward so bar reads crisply from every orbit & overhead angle
  const plateA = new THREE.Group();
  plateA.rotation.x = -0.35;
  plateA.add(bg, fill);

  const plateB = new THREE.Group();
  plateB.rotation.y = Math.PI * 0.5;
  plateB.rotation.x = -0.35;
  const bgB = new THREE.Mesh(bg.geometry, bgMat);
  bgB.name = '__hp_bar__';
  bgB.renderOrder = 20;
  const fillB = new THREE.Mesh(fillGeo, fillMat);
  fillB.name = '__hp_bar__';
  fillB.position.set(-barWidth * 0.5, 0, 0.005);
  fillB.renderOrder = 21;
  plateB.add(bgB, fillB);

  holder.add(plateA, plateB);

  return (ratio: number, visible: boolean) => {
    const r = THREE.MathUtils.clamp(ratio, 0, 1);
    holder.visible = visible && r > 0.001;
    if (!holder.visible) return;

    const sx = Math.max(0.02, r);
    fill.scale.x = sx;
    fillB.scale.x = sx;

    if (r > 0.55) {
      fillMat.color.setHex(0xef4444);
    } else if (r > 0.25) {
      fillMat.color.setHex(0xf59e0b);
    } else {
      fillMat.color.setHex(0xfef08a);
    }
  };
}

function buildWeaponMeshes(): {
  pistolGroup: THREE.Group;
  shotgunGroup: THREE.Group;
} {
  const gunMetal = makeToonMat(0x2c3543);
  const darkGrip = makeToonMat(0x1a202a);
  const woodStock = makeToonMat(0x7c5030);

  // Suppressed Pistol (sculpted cylinders & capsules)
  const pistolGroup = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.18, 4, 8), gunMetal);
  pSlide.rotation.x = Math.PI / 2;
  pSlide.position.set(0, 0.04, 0.12);
  const pGrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.1, 4, 8), darkGrip);
  pGrip.position.set(0, -0.04, 0.02);
  pGrip.rotation.x = -0.24;
  const pSuppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 8), darkGrip);
  pSuppressor.rotation.x = Math.PI / 2;
  pSuppressor.position.set(0, 0.045, 0.34);
  pistolGroup.add(pSlide, pGrip, pSuppressor);
  pistolGroup.visible = false;

  // Scavenged Trench Shotgun
  const shotgunGroup = new THREE.Group();
  const sStock = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.22, 4, 8), woodStock);
  sStock.rotation.x = Math.PI / 2 + 0.1;
  sStock.position.set(0, 0.0, -0.1);
  const sReceiver = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.18, 4, 8), gunMetal);
  sReceiver.rotation.x = Math.PI / 2;
  sReceiver.position.set(0, 0.03, 0.12);
  const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.58, 8), gunMetal);
  sBarrel.rotation.x = Math.PI / 2;
  sBarrel.position.set(0, 0.055, 0.46);
  const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 8), gunMetal);
  sTube.rotation.x = Math.PI / 2;
  sTube.position.set(0, 0.015, 0.42);
  const sPump = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 8), woodStock);
  sPump.rotation.x = Math.PI / 2;
  sPump.position.set(0, 0.015, 0.44);
  shotgunGroup.add(sStock, sReceiver, sBarrel, sTube, sPump);
  shotgunGroup.visible = false;

  return { pistolGroup, shotgunGroup };
}

/**
 * Helper to build a sculpted organic human/zombie head (Sphere cranium + tapered jaw + neck).
 * ZERO BoxGeometry!
 */
function buildSculptedHead(skinMat: THREE.Material, scale = 1.0): THREE.Group {
  const head = new THREE.Group();

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068 * scale, 0.082 * scale, 0.11 * scale, 8),
    skinMat
  );
  neck.position.y = 0.02 * scale;

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.145 * scale, 12, 10), skinMat);
  cranium.scale.set(0.92, 1.08, 0.98);
  cranium.position.y = 0.175 * scale;

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.105 * scale, 10, 8), skinMat);
  jaw.scale.set(0.86, 0.92, 0.96);
  jaw.position.set(0, 0.105 * scale, 0.032 * scale);

  head.add(neck, cranium, jaw);
  return head;
}

/**
 * Helper to build an articulated 2-segment organic limb (shoulder/hip sphere + capsule upper + joint sphere + capsule lower + hand/boot).
 * ZERO BoxGeometry!
 */
function buildOrganicArm(opts: {
  side: 1 | -1;
  offsetX: number;
  offsetY: number;
  upperLen: number;
  lowerLen: number;
  radius: number;
  upperMat: THREE.Material;
  lowerMat: THREE.Material;
  handMat: THREE.Material;
}): { shoulder: THREE.Group; elbow: THREE.Group } {
  const { side, offsetX, offsetY, upperLen, lowerLen, radius, upperMat, lowerMat, handMat } = opts;

  const shoulder = new THREE.Group();
  shoulder.position.set(side * offsetX, offsetY, 0);

  const deltoid = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.18, 10, 8), upperMat);
  const upper = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius * 0.95, Math.max(0.06, upperLen - radius * 1.4), 5, 8),
    upperMat
  );
  upper.position.y = -upperLen * 0.5;
  shoulder.add(deltoid, upper);

  const elbow = new THREE.Group();
  elbow.position.y = -upperLen;
  shoulder.add(elbow);

  const lower = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius * 0.82, Math.max(0.06, lowerLen - radius * 1.2), 5, 8),
    lowerMat
  );
  lower.position.y = -lowerLen * 0.5;

  const hand = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.85, 8, 8), handMat);
  hand.scale.set(0.86, 1.15, 0.95);
  hand.position.y = -lowerLen - radius * 0.45;
  elbow.add(lower, hand);

  return { shoulder, elbow };
}

function buildOrganicLeg(opts: {
  side: 1 | -1;
  offsetX: number;
  offsetY: number;
  thighLen: number;
  shinLen: number;
  radius: number;
  pantsMat: THREE.Material;
  bootMat: THREE.Material;
}): { hip: THREE.Group; knee: THREE.Group } {
  const { side, offsetX, offsetY, thighLen, shinLen, radius, pantsMat, bootMat } = opts;

  const hip = new THREE.Group();
  hip.position.set(side * offsetX, offsetY, 0);

  const thigh = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, Math.max(0.08, thighLen - radius * 1.4), 5, 8),
    pantsMat
  );
  thigh.position.y = -thighLen * 0.5;
  hip.add(thigh);

  const knee = new THREE.Group();
  knee.position.y = -thighLen;
  hip.add(knee);

  const shin = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius * 0.84, Math.max(0.08, shinLen - radius * 1.2), 5, 8),
    pantsMat
  );
  shin.position.y = -shinLen * 0.5;

  const boot = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.84, 0.14, 5, 8), bootMat);
  boot.rotation.x = Math.PI * 0.5;
  boot.position.set(0, -shinLen - 0.04, 0.055);
  knee.add(shin, boot);

  return { hip, knee };
}

/**
 * ALPHA Z (Cole Mercer) — Sculpted indie-console protagonist (ZERO BoxGeometry!).
 * Weathered olive hooded parka, cross-body leather satchel strap, rounded field backpack,
 * sculpted 2-segment organic limbs, crisp #0d1524 ink silhouette outline, glowing pale-emerald
 * eyes (#4ade80), and full 10-state animations including deep crouch-sneak, sprint, MGSV dolphin
 * crouch-dive, and ladder climb!
 */
export function createAlphaZMesh(): AnimatedRig {
  return createBespokeAlphaZRig(false);
}

function createAlphaZProceduralMesh(): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const parkaMat = makeToonMat(0x5d6e47);
  const parkaDarkMat = makeToonMat(0x445134);
  const patchMat = makeToonMat(0x7c6f52);
  const strapMat = makeToonMat(0x5a3e28);
  const pantsMat = makeToonMat(0x3a4638);
  const bootMat = makeToonMat(0x593e29);
  const skinMat = makeToonMat(0x98ad9a);
  const hairMat = makeToonMat(0x382c23);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.96;
  root.add(pelvis);

  const hipCore = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), parkaDarkMat);
  hipCore.scale.set(1.12, 0.78, 0.84);
  pelvis.add(hipCore);

  const torso = new THREE.Group();
  torso.position.y = 0.06;
  pelvis.add(torso);

  // Sculpted tapered athletic parka torso + flared coat skirt + collar torus
  const ribcage = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.185, 0.52, 12), parkaMat);
  ribcage.scale.set(1.06, 1.0, 0.72);
  ribcage.position.y = 0.28;
  torso.add(ribcage);

  const coatSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.255, 0.24, 12), parkaDarkMat);
  coatSkirt.scale.set(1.06, 1.0, 0.76);
  coatSkirt.position.y = -0.02;
  torso.add(coatSkirt);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.028, 6, 14), strapMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.06, 0.78, 1);
  belt.position.y = 0.08;
  torso.add(belt);

  // Cross-body leather satchel strap + rounded hip pouch
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 6, 16), strapMat);
  strap.position.set(0, 0.30, 0);
  strap.rotation.y = Math.PI * 0.5;
  strap.rotation.x = 0.58;
  strap.scale.set(0.75, 1.15, 1);
  const pouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.09, 5, 8), strapMat);
  pouch.position.set(0.24, 0.04, -0.04);
  torso.add(strap, pouch);

  // Rounded field backpack
  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.20, 6, 10), patchMat);
  pack.scale.set(1.05, 1.0, 0.62);
  pack.position.set(0, 0.31, -0.21);
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.30, 8), parkaDarkMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.49, -0.20);
  torso.add(pack, bedroll);

  // Hooded collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.052, 7, 14), parkaDarkMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.53, -0.01);
  torso.add(collar);

  // Sculpted organic head + draped parka hood + glowing pale-emerald eyes
  const head = buildSculptedHead(skinMat, 1.0);
  head.position.set(0, 0.56, 0.02);
  torso.add(head);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.position.set(0, 0.19, -0.01);
  head.add(hairCap);

  // Draped rounded hood shell framing the skull
  const hoodDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.72),
    parkaMat
  );
  hoodDome.scale.set(1.0, 1.05, 1.12);
  hoodDome.rotation.x = -0.32;
  hoodDome.position.set(0, 0.185, -0.035);
  const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.032, 6, 14), parkaDarkMat);
  hoodRim.position.set(0, 0.18, 0.055);
  hoodRim.rotation.x = 0.12;
  head.add(hoodDome, hoodRim);

  // Signature glowing pale-emerald eyes (#4ade80)
  const eyeGeo = new THREE.SphereGeometry(0.026, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.name = '__no_outline__';
  leftEye.position.set(0.054, 0.185, 0.128);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.name = '__no_outline__';
  rightEye.position.set(-0.054, 0.185, 0.128);
  head.add(leftEye, rightEye);

  // Organic 2-segment arms & legs
  const leftArm = buildOrganicArm({
    side: 1,
    offsetX: 0.27,
    offsetY: 0.47,
    upperLen: 0.29,
    lowerLen: 0.27,
    radius: 0.068,
    upperMat: parkaMat,
    lowerMat: parkaDarkMat,
    handMat: skinMat,
  });
  const rightArm = buildOrganicArm({
    side: -1,
    offsetX: 0.27,
    offsetY: 0.47,
    upperLen: 0.29,
    lowerLen: 0.27,
    radius: 0.068,
    upperMat: parkaMat,
    lowerMat: parkaDarkMat,
    handMat: skinMat,
  });
  torso.add(leftArm.shoulder, rightArm.shoulder);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.29, 0.05);
  weaponMount.rotation.x = Math.PI * 0.5;
  rightArm.elbow.add(weaponMount);
  const { pistolGroup, shotgunGroup } = buildWeaponMeshes();
  weaponMount.add(pistolGroup, shotgunGroup);

  const leftLeg = buildOrganicLeg({
    side: 1,
    offsetX: 0.125,
    offsetY: -0.04,
    thighLen: 0.44,
    shinLen: 0.42,
    radius: 0.082,
    pantsMat,
    bootMat,
  });
  const rightLeg = buildOrganicLeg({
    side: -1,
    offsetX: 0.125,
    offsetY: -0.04,
    thighLen: 0.44,
    shinLen: 0.42,
    radius: 0.082,
    pantsMat,
    bootMat,
  });
  pelvis.add(leftLeg.hip, rightLeg.hip);

  addOutlinesToCharacter(group, 0.017);
  enableShadows(group);

  let equippedWeapon: WeaponId = 'none';
  let walkPhase = 0;
  let crouchBlend = 0;
  let sprintBlend = 0;
  let diveBlend = 0;
  let attackBlend = 0;

  const setHighlighted = attachHighlightHelper(group);
  const setHealthBar = attachHealthBar(group, 2.08);

  return {
    group,
    setWeapon(weapon: WeaponId) {
      equippedWeapon = weapon;
      pistolGroup.visible = weapon === 'pistol';
      shotgunGroup.visible = weapon === 'shotgun';
    },
    setHighlighted,
    setHealthBar,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      const targetCrouch = state === 'crouch' ? 1 : 0;
      const targetSprint = state === 'sprint' ? 1 : 0;
      const targetDive = state === 'dive' ? 1 : 0;
      const targetAttack = state === 'attack' ? 1 : 0;

      crouchBlend += (targetCrouch - crouchBlend) * Math.min(1, step * 13);
      sprintBlend += (targetSprint - sprintBlend) * Math.min(1, step * 11);
      diveBlend += (targetDive - diveBlend) * Math.min(1, step * 16);
      attackBlend += (targetAttack - attackBlend) * Math.min(1, step * 16);

      if (state === 'dead') {
        pelvis.position.y += (0.18 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        torso.rotation.x = 0;
        leftLeg.hip.rotation.x = 0;
        leftLeg.knee.rotation.x = 0.2;
        rightLeg.hip.rotation.x = 0.15;
        rightLeg.knee.rotation.x = 0.1;
        return;
      }

      // Ladder Climb animation: alternating hand-over-hand & high knee lifts
      if (state === 'climb') {
        const climbSpeed = Math.max(2.2, speed * 3.5);
        walkPhase += step * climbSpeed;
        const c = Math.sin(walkPhase);
        root.rotation.x += (0.06 - root.rotation.x) * Math.min(1, step * 12);
        pelvis.position.y += (0.96 - pelvis.position.y) * Math.min(1, step * 12);
        torso.rotation.x = 0.08;
        torso.rotation.y = c * 0.14;
        torso.rotation.z = -c * 0.06;
        head.rotation.x = -0.35;
        head.rotation.y = 0;
        leftArm.shoulder.rotation.x = -2.15 + c * 0.72;
        rightArm.shoulder.rotation.x = -2.15 - c * 0.72;
        leftArm.elbow.rotation.x = -0.85 - Math.max(0, c) * 0.5;
        rightArm.elbow.rotation.x = -0.85 - Math.max(0, -c) * 0.5;
        leftLeg.hip.rotation.x = -0.68 - c * 0.52;
        rightLeg.hip.rotation.x = -0.68 + c * 0.52;
        leftLeg.knee.rotation.x = 1.05 + Math.max(0, -c) * 0.48;
        rightLeg.knee.rotation.x = 1.05 + Math.max(0, c) * 0.48;
        return;
      }

      // MGSV Dolphin Crouch-Dive! Full horizontal forward lunge (+1.25 rad), arms reaching forward!
      if (diveBlend > 0.04) {
        const diveTilt = 1.25 * diveBlend;
        root.rotation.x += (diveTilt - root.rotation.x) * Math.min(1, step * 16);
        pelvis.position.y += (THREE.MathUtils.lerp(0.96, 0.36, diveBlend) - pelvis.position.y) * Math.min(1, step * 16);
        torso.rotation.x = 0.12 * diveBlend;
        torso.rotation.y = 0;
        torso.rotation.z = 0;
        head.rotation.x = -0.95 * diveBlend;
        leftArm.shoulder.rotation.x = -2.85 * diveBlend;
        rightArm.shoulder.rotation.x = -2.85 * diveBlend;
        leftArm.elbow.rotation.x = -0.22;
        rightArm.elbow.rotation.x = -0.22;
        leftLeg.hip.rotation.x = 0.18 * diveBlend;
        rightLeg.hip.rotation.x = 0.32 * diveBlend;
        leftLeg.knee.rotation.x = 0.25 * diveBlend;
        rightLeg.knee.rotation.x = 0.42 * diveBlend;
        if (diveBlend > 0.65) return;
      } else {
        root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 12);
      }

      const moving = speed > 0.12;
      if (moving) {
        const rate =
          sprintBlend > 0.5
            ? 8.5 + speed * 1.9
            : crouchBlend > 0.5
            ? 5.0 + speed * 2.1
            : 5.8 + speed * 2.1;
        walkPhase += step * rate;
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const moveBlend = moving ? 1 : 0;

      const uprightBob = moving
        ? Math.abs(Math.cos(walkPhase)) * (0.055 + 0.035 * sprintBlend)
        : Math.sin(time * 2.2) * 0.014;
      const crouchBob = moving ? Math.abs(Math.cos(walkPhase)) * 0.045 : Math.sin(time * 2.6) * 0.012;

      // Pelvis drops -0.45m into unmistakable predator crouch!
      pelvis.position.y =
        0.96 - 0.45 * crouchBlend - 0.04 * sprintBlend + THREE.MathUtils.lerp(uprightBob, crouchBob, crouchBlend);

      // Upper torso pitch: upright (+0.04) -> sprint (+0.26) -> deep crouch (+0.65)
      const baseTorsoX = moving ? THREE.MathUtils.lerp(0.11, 0.26, sprintBlend) : 0.03;
      const crouchTorsoX = 0.65 + (moving ? 0.06 : 0);
      torso.rotation.x =
        THREE.MathUtils.lerp(baseTorsoX, crouchTorsoX, crouchBlend) + 0.34 * attackBlend;
      torso.rotation.z = moving ? Math.sin(walkPhase) * (0.045 + 0.035 * sprintBlend) : 0;
      torso.rotation.y = crouchBlend * (moving ? -swing * 0.16 : -0.14) + sprintBlend * -swing * 0.12;

      // Head tilts up to keep glowing pale-emerald eyes locked forward
      head.rotation.x = -torso.rotation.x * 0.82 + Math.sin(time * 1.9) * 0.03;
      head.rotation.y =
        state === 'idle' || (state === 'crouch' && !moving)
          ? Math.sin(time * 1.35) * 0.22
          : -torso.rotation.y * 0.5;

      // Legs: brisk jog -> wide athletic sprint -> deep predator crouch kneel/stalk!
      const strideAmp = THREE.MathUtils.lerp(0.76, 1.08, sprintBlend);
      const uprightHipL = swing * strideAmp;
      const uprightHipR = -swing * strideAmp;
      const uprightKneeL = moving ? Math.max(0, -swing) * (0.72 + 0.38 * sprintBlend) + 0.08 : 0.05;
      const uprightKneeR = moving ? Math.max(0, swing) * (0.72 + 0.38 * sprintBlend) + 0.08 : 0.05;

      const crouchIdleHipL = -1.26;
      const crouchIdleKneeL = 1.46;
      const crouchIdleHipR = -0.34;
      const crouchIdleKneeR = 1.60;

      const crouchWalkHipL = -1.04 + swing * 0.64;
      const crouchWalkHipR = -1.04 - swing * 0.64;
      const crouchWalkKneeL = 1.40 + Math.max(0, -swing) * 0.44;
      const crouchWalkKneeR = 1.40 + Math.max(0, swing) * 0.44;

      const crouchHipL = THREE.MathUtils.lerp(crouchIdleHipL, crouchWalkHipL, moveBlend);
      const crouchHipR = THREE.MathUtils.lerp(crouchIdleHipR, crouchWalkHipR, moveBlend);
      const crouchKneeL = THREE.MathUtils.lerp(crouchIdleKneeL, crouchWalkKneeL, moveBlend);
      const crouchKneeR = THREE.MathUtils.lerp(crouchIdleKneeR, crouchWalkKneeR, moveBlend);

      leftLeg.hip.rotation.x = THREE.MathUtils.lerp(uprightHipL, crouchHipL, crouchBlend);
      rightLeg.hip.rotation.x = THREE.MathUtils.lerp(uprightHipR, crouchHipR, crouchBlend);
      leftLeg.knee.rotation.x = THREE.MathUtils.lerp(uprightKneeL, crouchKneeL, crouchBlend);
      rightLeg.knee.rotation.x = THREE.MathUtils.lerp(uprightKneeR, crouchKneeR, crouchBlend);
      leftLeg.hip.rotation.z = 0.14 * crouchBlend;
      rightLeg.hip.rotation.z = -0.14 * crouchBlend;

      // Arms: weapon aim vs sprint pump vs crouched stalk vs lunge bite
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
        const armSwingAmp = THREE.MathUtils.lerp(0.62, 1.05, sprintBlend);
        const uprightArmL = -swing * armSwingAmp - 0.15 * sprintBlend;
        const uprightArmR = swing * armSwingAmp - 0.15 * sprintBlend;
        const crouchArmL = -0.65 - swing * 0.34;
        const crouchArmR = -0.82 + swing * 0.34;

        leftArm.shoulder.rotation.x =
          THREE.MathUtils.lerp(uprightArmL, crouchArmL, crouchBlend) - 1.05 * attackBlend + lunge;
        rightArm.shoulder.rotation.x =
          THREE.MathUtils.lerp(uprightArmR, crouchArmR, crouchBlend) - 1.05 * attackBlend - lunge;
        leftArm.shoulder.rotation.y = 0;
        rightArm.shoulder.rotation.y = 0;
        leftArm.shoulder.rotation.z = 0.16 * crouchBlend;
        rightArm.shoulder.rotation.z = -0.16 * crouchBlend;

        const baseElbow = THREE.MathUtils.lerp(-0.22, -1.25, sprintBlend);
        leftArm.elbow.rotation.x = THREE.MathUtils.lerp(baseElbow, -0.78, crouchBlend) - 0.25 * attackBlend;
        rightArm.elbow.rotation.x = THREE.MathUtils.lerp(baseElbow, -0.72, crouchBlend) - 0.25 * attackBlend;
      }
    },
  };
}

/**
 * Strictly 3 Sculpted Organic Horde Zombie Classes (ZERO BoxGeometry!):
 * - 'normie': slouched everyday weathered sweater + jeans + asymmetric hands + crisp ink outline
 * - 'crawler': NO LEGS — torn dark coverall torso at y ~ 0.24 dragging swiftly on sculpted arms!
 * - 'brute': massive V-tapered hulking build in vivid orange hi-vis vest (#f97316) + reflective stripes!
 */
export function createCoopPartnerMesh(): AnimatedRig {
  return createBespokeAlphaZRig(true);
}

export function createZombieMesh(zClass: ZombieClass, cosmetic = 'default'): AnimatedRig {
  return createBespokeZombieRig(zClass, cosmetic);
}

function createZombieProceduralMesh(zClass: ZombieClass): AnimatedRig {
  if (zClass === 'crawler') {
    return createLeglessCrawlerMesh();
  }

  const isBrute = zClass === 'brute';
  const isSkittish = zClass === 'skittish';
  const isKamikaze = zClass === 'kamikaze';
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const scale = isBrute ? 1.36 : isSkittish ? 0.86 : isKamikaze ? 1.06 : 0.98;
  const skinMat = makeToonMat(
    isBrute ? 0xa5b09a : isKamikaze ? 0x9b6464 : isSkittish ? 0x8d88a8 : 0x94a38f
  );
  const eyeColor = isBrute
    ? 0xf97316
    : isKamikaze
      ? 0xef4444
      : isSkittish
        ? 0xa78bfa
        : 0x4ade80;
  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor });

  const torsoMat = makeToonMat(
    isBrute ? 0x9ea894 : isKamikaze ? 0x7f1d1d : isSkittish ? 0x3b3554 : 0x9c8062
  );
  const pantsMat = makeToonMat(isBrute ? 0x3b4d5e : 0x446082);
  const shoeMat = makeToonMat(isBrute ? 0x62442c : 0x3c3732);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.93 * scale;
  root.add(pelvis);

  const hipSphere = new THREE.Mesh(
    new THREE.SphereGeometry((isBrute ? 0.24 : 0.18) * scale, 10, 8),
    pantsMat
  );
  hipSphere.scale.set(1.12, 0.72, 0.86);
  pelvis.add(hipSphere);

  const torso = new THREE.Group();
  torso.position.y = 0.05 * scale;
  pelvis.add(torso);

  const chestH = 0.54 * scale;
  const topRad = (isBrute ? 0.34 : 0.22) * scale;
  const botRad = (isBrute ? 0.23 : 0.175) * scale;

  const ribcage = new THREE.Mesh(
    new THREE.CylinderGeometry(topRad, botRad, chestH, 12),
    torsoMat
  );
  ribcage.scale.set(1.06, 1.0, isBrute ? 0.84 : 0.72);
  ribcage.position.y = chestH * 0.5;
  torso.add(ribcage);

  if (isBrute) {
    // Broad sculpted traps/shoulders + vivid orange hi-vis construction vest (#f97316) + reflective stripes
    const traps = new THREE.Mesh(new THREE.SphereGeometry(topRad * 0.85, 10, 8), skinMat);
    traps.scale.set(1.32, 0.55, 0.86);
    traps.position.y = chestH * 0.9;
    torso.add(traps);

    const vestMat = makeToonMat(0xf97316, { emissive: 0x5c2204, emissiveIntensity: 0.32 });
    const stripeMat = makeToonMat(0xf1f5f9, { emissive: 0x94a3b8, emissiveIntensity: 0.38 });

    const vestShell = new THREE.Mesh(
      new THREE.CylinderGeometry(topRad * 1.05, botRad * 1.08, chestH * 0.92, 12, 1, false, 0.35, Math.PI * 1.78),
      vestMat
    );
    vestShell.scale.set(1.06, 1.0, 0.85);
    vestShell.position.y = chestH * 0.48;
    vestShell.rotation.y = -Math.PI * 0.4;

    const s1 = new THREE.Mesh(new THREE.TorusGeometry(topRad * 0.96, 0.036, 6, 16), stripeMat);
    s1.rotation.x = Math.PI / 2;
    s1.scale.set(1.08, 0.86, 1);
    s1.position.y = chestH * 0.58;
    const s2 = new THREE.Mesh(new THREE.TorusGeometry(botRad * 1.14, 0.036, 6, 16), stripeMat);
    s2.rotation.x = Math.PI / 2;
    s2.scale.set(1.08, 0.86, 1);
    s2.position.y = chestH * 0.25;
    torso.add(vestShell, s1, s2);
  } else {
    // Normie collar hem & weathered sweater fold
    const hem = new THREE.Mesh(new THREE.TorusGeometry(botRad * 1.04, 0.034, 6, 14), makeToonMat(0x7c644b));
    hem.rotation.x = Math.PI / 2;
    hem.scale.set(1.06, 0.74, 1);
    hem.position.y = 0.03;
    torso.add(hem);
  }

  // Sculpted organic head
  const head = buildSculptedHead(skinMat, isBrute ? 1.24 : 1.0);
  head.position.set(0, chestH + 0.02, 0.04);
  torso.add(head);

  if (isBrute) {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.14, 4, 6), makeToonMat(0x88927e));
    brow.rotation.z = Math.PI / 2;
    brow.position.set(0, 0.24, 0.145);
    head.add(brow);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      makeToonMat(0x443428)
    );
    hair.position.set(0, 0.19, -0.01);
    head.add(hair);
  }

  const eyeScale = isBrute ? 1.24 : 1.0;
  const eyeGeo = new THREE.SphereGeometry(0.024 * eyeScale, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.name = '__no_outline__';
  eyeL.position.set(0.055 * eyeScale, 0.185 * eyeScale, 0.128 * eyeScale);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.name = '__no_outline__';
  eyeR.position.set(-0.055 * eyeScale, 0.185 * eyeScale, 0.128 * eyeScale);
  head.add(eyeL, eyeR);

  // Sculpted 2-segment organic arms & legs
  const armMat = isBrute ? skinMat : torsoMat;
  const leftArm = buildOrganicArm({
    side: 1,
    offsetX: topRad * 1.15,
    offsetY: chestH * 0.85,
    upperLen: (isBrute ? 0.36 : 0.29) * scale,
    lowerLen: (isBrute ? 0.34 : 0.27) * scale,
    radius: isBrute ? 0.125 : 0.064,
    upperMat: armMat,
    lowerMat: isBrute ? skinMat : torsoMat,
    handMat: skinMat,
  });
  const rightArm = buildOrganicArm({
    side: -1,
    offsetX: topRad * 1.15,
    offsetY: chestH * 0.85,
    upperLen: (isBrute ? 0.36 : 0.29) * scale,
    lowerLen: (isBrute ? 0.34 : 0.27) * scale,
    radius: isBrute ? 0.125 : 0.064,
    upperMat: armMat,
    lowerMat: isBrute ? skinMat : torsoMat,
    handMat: skinMat,
  });
  torso.add(leftArm.shoulder, rightArm.shoulder);

  const leftLeg = buildOrganicLeg({
    side: 1,
    offsetX: (isBrute ? 0.175 : 0.12) * scale,
    offsetY: -0.04,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: isBrute ? 0.125 : 0.078,
    pantsMat,
    bootMat: shoeMat,
  });
  const rightLeg = buildOrganicLeg({
    side: -1,
    offsetX: (isBrute ? 0.175 : 0.12) * scale,
    offsetY: -0.04,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: isBrute ? 0.125 : 0.078,
    pantsMat,
    bootMat: shoeMat,
  });
  pelvis.add(leftLeg.hip, rightLeg.hip);

  addOutlinesToCharacter(group, isBrute ? 0.022 : 0.017);
  enableShadows(group);

  let walkPhase = Math.random() * Math.PI * 2;
  const setHighlighted = attachHighlightHelper(group);
  const setHealthBar = attachHealthBar(group, isBrute ? 2.65 : 2.02);

  return {
    group,
    setHighlighted,
    setHealthBar,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      if (state === 'dead') {
        pelvis.position.y += (0.16 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 8);

      const moving = speed > 0.1;
      const rate = isBrute ? 5.2 : 6.0;
      if (moving) walkPhase += step * (rate + speed * 1.5);

      const swing = moving ? Math.sin(walkPhase) : 0;
      const bob = moving ? Math.abs(Math.cos(walkPhase)) * (isBrute ? 0.08 : 0.05) : 0;
      pelvis.position.y = 0.93 * scale + bob;

      if (isBrute) {
        torso.rotation.x = 0.20 + (state === 'attack' ? Math.sin(time * 9.5) * 0.36 : 0);
        torso.rotation.z = swing * 0.085;
        head.rotation.x = -0.12;
        leftLeg.hip.rotation.x = swing * 0.58;
        rightLeg.hip.rotation.x = -swing * 0.58;
        leftLeg.knee.rotation.x = Math.max(0, -swing) * 0.48 + 0.08;
        rightLeg.knee.rotation.x = Math.max(0, swing) * 0.48 + 0.08;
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
        torso.rotation.x = 0.25 + (moving ? 0.09 : 0);
        torso.rotation.z = 0.13 + Math.sin(walkPhase * 0.5 + time * 1.4) * 0.07;
        head.rotation.z = -0.24 + Math.sin(time * 2.0) * 0.08;
        leftLeg.hip.rotation.x = swing * 0.58;
        rightLeg.hip.rotation.x = -swing * 0.46;
        leftLeg.knee.rotation.x = Math.max(0, -swing) * 0.46 + 0.1;
        rightLeg.knee.rotation.x = Math.max(0, swing) * 0.42 + 0.1;
        leftArm.shoulder.rotation.x = -0.92 + Math.sin(time * 2.6) * 0.14;
        rightArm.shoulder.rotation.x = -0.48 - swing * 0.28;
        leftArm.elbow.rotation.x = -0.34;
        rightArm.elbow.rotation.x = -0.24;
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
 * CRITICAL: Sculpted Organic Legless Crawler — ZERO LEGS & ZERO BoxGeometry!
 * Prone torn dark maintenance coverall torso ending in frayed waist tatters at y ~ 0.24,
 * dragging swiftly forward with expressive alternating 2-segment reaching arm pulls!
 */
function createLeglessCrawlerMesh(): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.position.y = 0.24;
  group.add(root);

  const coverallMat = makeToonMat(0x364a66);
  const tornMat = makeToonMat(0x212d3e);
  const skinMat = makeToonMat(0x94a696);
  const cyanAccentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const torso = new THREE.Group();
  torso.rotation.x = 1.22;
  root.add(torso);

  // Sculpted prone torso + cyan collar stripe + torn ragged waist hem (NO LEGS!)
  const ribcage = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.165, 0.48, 12), coverallMat);
  ribcage.scale.set(1.06, 1.0, 0.72);
  ribcage.position.y = 0.16;
  torso.add(ribcage);

  const collarStripe = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.026, 6, 14), cyanAccentMat);
  collarStripe.name = '__no_outline__';
  collarStripe.rotation.x = Math.PI / 2;
  collarStripe.position.y = 0.37;
  torso.add(collarStripe);

  const waistStump = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), tornMat);
  waistStump.scale.set(1.05, 0.55, 0.76);
  waistStump.position.y = -0.10;
  torso.add(waistStump);

  // Ragged frayed cloth tatters trailing behind waist (zero leg geometry!)
  const tatterGeo = new THREE.ConeGeometry(0.055, 0.20, 6);
  for (let i = -1; i <= 1; i++) {
    const tatter = new THREE.Mesh(tatterGeo, coverallMat);
    tatter.position.set(i * 0.10, -0.21, i === 0 ? -0.04 : 0.04);
    tatter.rotation.x = Math.PI + 0.25;
    tatter.rotation.z = i * 0.18;
    torso.add(tatter);
  }

  // Sculpted head looking forward along +Z
  const head = buildSculptedHead(skinMat, 0.96);
  head.position.set(0, 0.41, 0.04);
  head.rotation.x = -0.92;
  torso.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.024, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, cyanAccentMat);
  eyeL.name = '__no_outline__';
  eyeL.position.set(0.052, 0.175, 0.122);
  const eyeR = new THREE.Mesh(eyeGeo, cyanAccentMat);
  eyeR.name = '__no_outline__';
  eyeR.position.set(-0.052, 0.175, 0.122);
  head.add(eyeL, eyeR);

  // Sculpted 2-segment reaching arms
  const leftArm = buildOrganicArm({
    side: 1,
    offsetX: 0.24,
    offsetY: 0.34,
    upperLen: 0.31,
    lowerLen: 0.29,
    radius: 0.062,
    upperMat: coverallMat,
    lowerMat: skinMat,
    handMat: skinMat,
  });
  const rightArm = buildOrganicArm({
    side: -1,
    offsetX: 0.24,
    offsetY: 0.34,
    upperLen: 0.31,
    lowerLen: 0.29,
    radius: 0.062,
    upperMat: coverallMat,
    lowerMat: skinMat,
    handMat: skinMat,
  });
  torso.add(leftArm.shoulder, rightArm.shoulder);

  addOutlinesToCharacter(group, 0.016);
  enableShadows(group);

  let crawlPhase = Math.random() * Math.PI * 2;
  const setHighlighted = attachHighlightHelper(group);
  const setHealthBar = attachHealthBar(group, 1.05);

  return {
    group,
    setHighlighted,
    setHealthBar,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      if (state === 'dead') {
        root.position.y += (0.10 - root.position.y) * Math.min(1, step * 8);
        torso.rotation.x += (Math.PI * 0.5 - torso.rotation.x) * Math.min(1, step * 8);
        return;
      }

      const moving = speed > 0.1;
      if (moving) crawlPhase += step * (9.2 + speed * 2.3);

      const pullL = moving ? Math.sin(crawlPhase) : Math.sin(time * 2.2) * 0.14;
      const pullR = moving ? Math.sin(crawlPhase + Math.PI) : -Math.sin(time * 2.2) * 0.14;

      root.position.y = 0.24 + (moving ? Math.abs(Math.sin(crawlPhase)) * 0.05 : Math.sin(time * 2.4) * 0.012);
      torso.rotation.x = 1.22 + (moving ? Math.sin(crawlPhase * 2) * 0.07 : 0);
      torso.rotation.y = moving ? Math.cos(crawlPhase) * 0.22 : Math.sin(time * 1.8) * 0.06;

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

let civilianVariantIndex = 0;
const CIVILIAN_JACKET_PALETTE = [
  { jacket: 0xb8523d, beanie: 0x3b4d63, pants: 0x3d5575 }, // warm rust flannel jacket + slate beanie
  { jacket: 0x2f7572, beanie: 0xc28a38, pants: 0x364152 }, // cozy teal hoodie + mustard beanie
  { jacket: 0xc48b35, beanie: 0x4b3b32, pants: 0x3c4f69 }, // golden fleece vest + brown hair/cap
  { jacket: 0x803e52, beanie: 0x2f4354, pants: 0x354254 }, // warm burgundy parka + navy beanie
];

/**
 * Sculpted Organic Human Characters (ZERO BoxGeometry!):
 * - 'civilian': everyday warm jackets/hoodies/beanies, NO weapon, supports 'warm_hands' at campfires!
 * - 'guard' | 'shotgunner' | 'sniper' | 'pyro' | 'nemesis_dale' | 'nemesis_mara'
 * All feature crisp #0d1524 ink outlines, floating health bars, and blast-injured ground crawl!
 */
export function createHumanMesh(archetype: HumanArchetype): AnimatedRig {
  return createBespokeHumanRig(archetype);
}

function createHumanProceduralMesh(archetype: HumanArchetype): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const isCiv = archetype === 'civilian';
  const civStyle = CIVILIAN_JACKET_PALETTE[civilianVariantIndex++ % CIVILIAN_JACKET_PALETTE.length];

  const skinMat = makeToonMat(0xe6ba96);
  const darkPants = makeToonMat(isCiv ? civStyle.pants : 0x313e52);
  const bootMat = makeToonMat(0x3a2e25);
  const metalMat = makeToonMat(0x323e4d);

  const isTall = archetype === 'nemesis_mara' || archetype === 'nemesis_dale';
  const scale = isTall ? 1.07 : isCiv ? 0.96 : 1.0;

  let jacketColor = 0x455a75;
  if (isCiv) jacketColor = civStyle.jacket;
  else if (archetype === 'shotgunner') jacketColor = 0x283446;
  else if (archetype === 'sniper') jacketColor = 0x455547;
  else if (archetype === 'pyro') jacketColor = 0xe87b16;
  else if (archetype === 'nemesis_dale') jacketColor = 0xb8a57a;
  else if (archetype === 'nemesis_mara') jacketColor = 0x25354f;

  const jacketMat = makeToonMat(jacketColor);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.94 * scale;
  root.add(pelvis);

  const hipSphere = new THREE.Mesh(new THREE.SphereGeometry(0.185 * scale, 10, 8), darkPants);
  hipSphere.scale.set(1.08, 0.72, 0.84);
  pelvis.add(hipSphere);

  const torso = new THREE.Group();
  torso.position.y = 0.05 * scale;
  pelvis.add(torso);

  const chestH = 0.54 * scale;
  const ribcage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23 * scale, 0.18 * scale, chestH, 12),
    jacketMat
  );
  ribcage.scale.set(1.06, 1.0, 0.74);
  ribcage.position.y = chestH * 0.5;
  torso.add(ribcage);

  // Archetype-specific sculpted torso gear
  if (isCiv) {
    // Cozy rolled hood/collar scarf
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.135 * scale, 0.045, 7, 14),
      makeToonMat(civStyle.beanie)
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = chestH * 0.96;
    torso.add(scarf);
  } else if (archetype === 'guard') {
    const hiVis = makeToonMat(0xf97316);
    const stripe = makeToonMat(0xfde047, { emissive: 0x713f12, emissiveIntensity: 0.35 });
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.242, 0.196, 0.45, 12), hiVis);
    vest.scale.set(1.06, 1.0, 0.77);
    vest.position.y = 0.27;
    const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.025, 6, 14), stripe);
    band1.rotation.x = Math.PI / 2;
    band1.scale.set(1.07, 0.79, 1);
    band1.position.y = 0.18;
    const band2 = band1.clone();
    band2.position.y = 0.34;
    torso.add(vest, band1, band2);
  } else if (archetype === 'shotgunner') {
    const armorMat = makeToonMat(0x1f2a3b);
    const rig = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.21, 0.46, 12), armorMat);
    rig.scale.set(1.08, 1.0, 0.82);
    rig.position.y = 0.28;
    torso.add(rig);
  } else if (archetype === 'pyro') {
    const tankMat = makeToonMat(0xea580c);
    const tankGeo = new THREE.CapsuleGeometry(0.088, 0.34, 5, 10);
    const tankL = new THREE.Mesh(tankGeo, tankMat);
    tankL.position.set(0.105, 0.30, -0.22);
    const tankR = new THREE.Mesh(tankGeo, tankMat);
    tankR.position.set(-0.105, 0.30, -0.22);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.028, 6, 14), makeToonMat(0xfacc15));
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.06, 0.78, 1);
    band.position.y = 0.22;
    torso.add(tankL, tankR, band);
  } else if (archetype === 'nemesis_dale') {
    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.02, 6),
      makeToonMat(0xfacc15, { emissive: 0x854d0e, emissiveIntensity: 0.45 })
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.11, 0.36, 0.18);
    const megaphone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 10), makeToonMat(0xe2e8f0));
    megaphone.rotation.z = Math.PI * 0.42;
    megaphone.position.set(0.27, 0.04, 0.05);
    torso.add(badge, megaphone);
  } else if (archetype === 'nemesis_mara') {
    const coatFlared = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.29, 0.44, 12), makeToonMat(0x1b2940));
    coatFlared.scale.set(1.06, 1.0, 0.8);
    coatFlared.position.y = -0.18;
    const rankTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.225, 0.022, 6, 14),
      makeToonMat(0xf59e0b, { emissive: 0x78350f, emissiveIntensity: 0.5 })
    );
    rankTrim.rotation.x = Math.PI / 2;
    rankTrim.scale.set(1.08, 0.78, 1);
    rankTrim.position.y = 0.44;
    torso.add(coatFlared, rankTrim);
  }

  // Sculpted organic head + headgear
  const head = buildSculptedHead(skinMat, scale);
  head.position.set(0, chestH + 0.02, 0);
  torso.add(head);

  if (isCiv) {
    // Sculpted cozy knit beanie with rolled cuff
    const beanieMat = makeToonMat(civStyle.beanie);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.155 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      beanieMat
    );
    dome.position.y = 0.19 * scale;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.142 * scale, 0.028, 6, 14), beanieMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.215 * scale;
    head.add(dome, cuff);
  } else if (archetype === 'guard' || archetype === 'nemesis_dale') {
    const capMat = makeToonMat(archetype === 'nemesis_dale' ? 0x8a7652 : 0x2a3b52);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.155 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      capMat
    );
    dome.position.y = 0.20 * scale;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.02, 10, 1, false, -1.0, 2.0), capMat);
    brim.position.set(0, 0.215 * scale, 0.09 * scale);
    head.add(dome, brim);
  } else if (archetype === 'shotgunner' || archetype === 'nemesis_mara' || archetype === 'sniper') {
    const helmetMat = makeToonMat(archetype === 'sniper' ? 0x3b4a3e : 0x1e2b3e);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.172 * scale, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMat
    );
    helmet.position.y = 0.195 * scale;
    const visorColor = archetype === 'nemesis_mara' ? 0xf59e0b : 0x38bdf8;
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.156 * scale, 0.156 * scale, 0.075, 12, 1, true, -0.85, 1.7),
      new THREE.MeshBasicMaterial({ color: visorColor, side: THREE.DoubleSide })
    );
    visor.name = '__no_outline__';
    visor.position.set(0, 0.185 * scale, 0.015);
    head.add(helmet, visor);
  } else if (archetype === 'pyro') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.168, 10, 10), makeToonMat(0x2d3038));
    hood.position.y = 0.175;
    const goggles = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036, 0.12, 4, 6),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    goggles.name = '__no_outline__';
    goggles.rotation.z = Math.PI / 2;
    goggles.position.set(0, 0.19, 0.145);
    head.add(hood, goggles);
  }

  // Sculpted 2-segment organic arms & legs
  const leftArm = buildOrganicArm({
    side: 1,
    offsetX: 0.255 * scale,
    offsetY: chestH * 0.86,
    upperLen: 0.28 * scale,
    lowerLen: 0.26 * scale,
    radius: 0.064 * scale,
    upperMat: jacketMat,
    lowerMat: jacketMat,
    handMat: skinMat,
  });
  const rightArm = buildOrganicArm({
    side: -1,
    offsetX: 0.255 * scale,
    offsetY: chestH * 0.86,
    upperLen: 0.28 * scale,
    lowerLen: 0.26 * scale,
    radius: 0.064 * scale,
    upperMat: jacketMat,
    lowerMat: jacketMat,
    handMat: skinMat,
  });
  torso.add(leftArm.shoulder, rightArm.shoulder);

  const leftLeg = buildOrganicLeg({
    side: 1,
    offsetX: 0.12 * scale,
    offsetY: -0.04,
    thighLen: 0.43 * scale,
    shinLen: 0.41 * scale,
    radius: 0.078 * scale,
    pantsMat: darkPants,
    bootMat,
  });
  const rightLeg = buildOrganicLeg({
    side: -1,
    offsetX: 0.12 * scale,
    offsetY: -0.04,
    thighLen: 0.43 * scale,
    shinLen: 0.41 * scale,
    radius: 0.078 * scale,
    pantsMat: darkPants,
    bootMat,
  });
  pelvis.add(leftLeg.hip, rightLeg.hip);

  // Flashlight & weapon assembly (OMITTED for unarmed Civilians!)
  let flashlightOrigin: THREE.Object3D | undefined;
  let lensMat: THREE.MeshBasicMaterial | null = null;

  if (!isCiv) {
    const handEquip = new THREE.Group();
    handEquip.position.set(0, -0.28 * scale, 0.05);
    handEquip.rotation.x = Math.PI * 0.5;
    rightArm.elbow.add(handEquip);

    lensMat = new THREE.MeshBasicMaterial({ color: 0xffbe55 });
    flashlightOrigin = new THREE.Object3D();

    if (archetype === 'guard') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.24, 8), metalMat);
      body.rotation.x = Math.PI / 2;
      body.position.z = 0.12;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 8), lensMat);
      lens.name = '__no_outline__';
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.245;
      flashlightOrigin.position.set(0, 0, 0.26);
      handEquip.add(body, lens, flashlightOrigin);
    } else if (archetype === 'pyro') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 8), metalMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.20;
      const flameTip = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), lensMat);
      flameTip.name = '__no_outline__';
      flameTip.position.z = 0.44;
      lensMat.color.setHex(0xf97316);
      flashlightOrigin.position.set(0, 0, 0.46);
      handEquip.add(shaft, flameTip, flashlightOrigin);
    } else {
      const barrelLen = archetype === 'sniper' ? 0.78 : archetype === 'nemesis_mara' ? 0.62 : 0.56;
      const receiver = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.22, 4, 8), metalMat);
      receiver.rotation.x = Math.PI / 2;
      receiver.position.set(0, 0.02, 0.10);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, barrelLen, 8), metalMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.04, 0.18 + barrelLen * 0.5);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 8), lensMat);
      lens.name = '__no_outline__';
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
  }

  addOutlinesToCharacter(group, 0.017);
  enableShadows(group);

  let walkPhase = Math.random() * Math.PI * 2;
  const setHighlighted = attachHighlightHelper(group);
  const setHealthBar = attachHealthBar(group, 2.08 * scale);

  return {
    group,
    flashlightOrigin,
    setHighlighted,
    setHealthBar,
    setFlashlightColor(hex: number) {
      if (lensMat) lensMat.color.setHex(hex);
    },
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      if (state === 'dead') {
        pelvis.position.y += (0.16 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }

      // Blast-injured crawl state (player can bite into a legless Crawler!)
      if (state === 'injured') {
        pelvis.position.y += (0.28 - pelvis.position.y) * Math.min(1, step * 9);
        root.rotation.x += (1.16 - root.rotation.x) * Math.min(1, step * 9);
        const crawlPulse = Math.sin(time * 5.2);
        torso.rotation.x = 0.08;
        torso.rotation.z = crawlPulse * 0.12;
        head.rotation.x = -0.85 + Math.sin(time * 3.8) * 0.1;
        head.rotation.y = Math.sin(time * 2.5) * 0.25;
        leftArm.shoulder.rotation.x = -1.95 - crawlPulse * 0.45;
        rightArm.shoulder.rotation.x = -1.95 + crawlPulse * 0.45;
        leftArm.elbow.rotation.x = -0.35;
        rightArm.elbow.rotation.x = -0.35;
        leftLeg.hip.rotation.x = 0.22 + crawlPulse * 0.08;
        rightLeg.hip.rotation.x = 0.34 - crawlPulse * 0.08;
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 10);

      // Campfire Civilian warming hands pose!
      if (state === 'warm_hands') {
        pelvis.position.y += (0.94 * scale - pelvis.position.y) * Math.min(1, step * 10);
        const rub = Math.sin(time * 4.8);
        torso.rotation.x = 0.16 + Math.sin(time * 1.4) * 0.03;
        torso.rotation.z = Math.sin(time * 1.1) * 0.03;
        head.rotation.x = 0.10;
        head.rotation.y = Math.sin(time * 0.9) * 0.22;
        leftLeg.hip.rotation.x = 0;
        rightLeg.hip.rotation.x = 0;
        leftLeg.knee.rotation.x = 0.08;
        rightLeg.knee.rotation.x = 0.08;
        leftArm.shoulder.rotation.x = -0.88 + rub * 0.06;
        rightArm.shoulder.rotation.x = -0.88 - rub * 0.06;
        leftArm.shoulder.rotation.y = -0.34;
        rightArm.shoulder.rotation.y = 0.34;
        leftArm.elbow.rotation.x = -0.68 + rub * 0.08;
        rightArm.elbow.rotation.x = -0.68 - rub * 0.08;
        return;
      }

      const moving = speed > 0.1;
      const isSprint = state === 'sprint';
      if (moving) {
        walkPhase += step * ((isSprint ? 8.2 : 5.0) + speed * 1.9);
      }

      const swing = moving ? Math.sin(walkPhase) : 0;
      const bob = moving ? Math.abs(Math.cos(walkPhase)) * 0.045 : Math.sin(time * 2.0) * 0.01;
      pelvis.position.y += (0.94 * scale + bob - pelvis.position.y) * Math.min(1, step * 12);
      torso.rotation.x = isSprint ? 0.22 : moving ? 0.08 : 0.02;
      torso.rotation.z = 0;

      const stride = isSprint ? 0.92 : 0.65;
      leftLeg.hip.rotation.x = swing * stride;
      rightLeg.hip.rotation.x = -swing * stride;
      leftLeg.knee.rotation.x = moving ? Math.max(0, -swing) * 0.65 + 0.08 : 0.04;
      rightLeg.knee.rotation.x = moving ? Math.max(0, swing) * 0.65 + 0.08 : 0.04;

      const recoil = state === 'attack' ? Math.sin(time * 24) * 0.14 : 0;
      if (isCiv) {
        leftArm.shoulder.rotation.x = -swing * (isSprint ? 0.95 : 0.55);
        rightArm.shoulder.rotation.x = swing * (isSprint ? 0.95 : 0.55);
        leftArm.shoulder.rotation.y = 0;
        rightArm.shoulder.rotation.y = 0;
        leftArm.elbow.rotation.x = isSprint ? -1.1 : -0.2;
        rightArm.elbow.rotation.x = isSprint ? -1.1 : -0.2;
      } else if (archetype === 'guard') {
        rightArm.shoulder.rotation.x = -1.15 + recoil;
        rightArm.shoulder.rotation.y = Math.sin(time * 1.6) * 0.14;
        rightArm.elbow.rotation.x = -0.32;
        leftArm.shoulder.rotation.x = swing * 0.48;
        leftArm.shoulder.rotation.y = 0;
        leftArm.elbow.rotation.x = -0.25;
      } else {
        rightArm.shoulder.rotation.x = -1.22 + recoil;
        rightArm.shoulder.rotation.y = 0.2;
        rightArm.elbow.rotation.x = -0.36;
        leftArm.shoulder.rotation.x = -1.06 + recoil;
        leftArm.shoulder.rotation.y = -0.38;
        leftArm.elbow.rotation.x = -0.42;
      }

      head.rotation.x = 0;
      head.rotation.y = moving ? 0 : Math.sin(time * 1.4) * 0.28;
    },
  };
}

/**
 * 3D World-Space Bite Lock-On Reticle:
 * Snappy rotating emerald (stealth instant-bite) or amber (combat bite) diamond frame + ground ring
 * floating around the currently targeted human.
 */
export function createBiteReticle(): BiteReticleHandle {
  const group = new THREE.Group();
  group.visible = false;

  const mat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthTest: false,
  });

  // Outer rotating diamond ring floating at chest height
  const diamond = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 4), mat);
  diamond.position.y = 1.15;
  diamond.renderOrder = 25;

  // Crisp inner lock-on corners
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.30, 4), mat);
  inner.position.y = 1.15;
  inner.renderOrder = 26;

  // Ground indicator ring under feet
  const groundRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 24), mat);
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.08;
  groundRing.renderOrder = 24;

  // Overhead small downward chevron pointer
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 4), mat);
  pointer.rotation.x = Math.PI;
  pointer.position.y = 2.22;
  pointer.renderOrder = 26;

  group.add(diamond, inner, groundRing, pointer);

  let elapsed = 0;

  return {
    group,
    update(dt: number, pos: THREE.Vector3, isStealth: boolean, visible: boolean) {
      group.visible = visible;
      if (!visible) return;

      elapsed += Math.min(dt, 0.1);
      group.position.copy(pos);

      mat.color.setHex(isStealth ? 0x4ade80 : 0xf59e0b);
      const pulse = 1.0 + Math.sin(elapsed * 8.5) * 0.09;

      diamond.rotation.z = elapsed * 2.4;
      diamond.rotation.y = elapsed * 1.5;
      diamond.scale.setScalar(pulse);

      inner.rotation.z = -elapsed * 3.2;
      inner.rotation.y = elapsed * 1.5;
      inner.scale.setScalar(1.0 / pulse);

      groundRing.scale.setScalar(0.96 + Math.sin(elapsed * 6.5) * 0.08);
      pointer.position.y = 2.22 + Math.sin(elapsed * 7.5) * 0.12;
      pointer.rotation.y = elapsed * 3.0;
    },
  };
}

/**
 * Compact military C4 demolition charge brick with glowing crimson detonator LED
 * that sticks onto weak walls, gates, generators, or alarm posts when planted.
 */
export function createC4Mesh(): THREE.Group {
  const group = new THREE.Group();

  const blockMat = makeToonMat(0x55634a);
  const strapMat = makeToonMat(0x232a34);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const brick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.12), blockMat);
  const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.20, 0.14), strapMat);
  bandL.position.x = -0.09;
  const bandR = bandL.clone();
  bandR.position.x = 0.09;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), strapMat);
  cap.position.set(0, 0.11, 0);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), ledMat);
  led.name = '__no_outline__';
  led.position.set(0, 0.02, 0.075);

  const glow = new THREE.PointLight(0xef4444, 2.5, 3.2, 1.8);
  glow.position.set(0, 0.02, 0.16);

  addStylizedOutline(brick, 0.014, 0x0d1524);
  group.add(brick, bandL, bandR, cap, led, glow);
  return group;
}

/**
 * Enterable Building Interior + Walkable/Dissolving Roof Assembly:
 * - Warm hardwood interior floor slab (y = 0.03)
 * - Hanging warm interior lamp + soft interior PointLight
 * - Detailed pitched suburban roof OR flat industrial walkable rooftop that smoothly dissolves
 *   via `setRoofOpacity(0..1)` when Alpha Z walks inside or switches to Blueprint!
 */
export function createBuildingInteriorMesh(def: BuildingInteriorDef): BuildingInteriorHandle {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);

  const { w, d, wallHeight, roofStyle } = def;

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

  const lampX = def.lampOffset?.x ?? 0;
  const lampZ = def.lampOffset?.z ?? 0;
  const lampY = Math.max(2.15, wallHeight - 0.24);

  const lampGroup = new THREE.Group();
  lampGroup.position.set(lampX, lampY, lampZ);

  const housingMat = makeStdMat(0x2a3542, 0.52, 0.55);
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xf7efe0 });
  const rodMat = makeStdMat(0x1f2833, 0.5, 0.6);

  const fixtureLen = Math.min(2.4, Math.max(1.2, Math.min(w, d) * 0.26));
  const housing = new THREE.Mesh(new THREE.BoxGeometry(fixtureLen, 0.09, 0.34), housingMat);
  const tubeL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, fixtureLen * 0.9, 8), tubeMat);
  tubeL.rotation.z = Math.PI * 0.5;
  tubeL.position.set(0, -0.055, -0.075);
  const tubeR = tubeL.clone();
  tubeR.position.z = 0.075;
  const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), rodMat);
  rodL.position.set(-fixtureLen * 0.36, 0.14, 0);
  const rodR = rodL.clone();
  rodR.position.x = fixtureLen * 0.36;

  const interiorLight = new THREE.PointLight(
    0xffe6c4,
    4.6,
    Math.max(11, Math.hypot(w, d) * 0.95),
    1.55
  );
  interiorLight.position.y = -0.26;
  lampGroup.add(housing, tubeL, tubeR, rodL, rodR, interiorLight);
  group.add(lampGroup);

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

  // Solid underside interior ceiling slab + structural joists (reads cleanly when looking up in FP!)
  const ceilingMat = registerRoofMat(
    new THREE.MeshStandardMaterial({
      color: 0x384556,
      roughness: 0.92,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.08, d - 0.08), ceilingMat);
  ceiling.position.y = -0.04;
  roofGroup.add(ceiling);

  const joistMat = registerRoofMat(
    new THREE.MeshStandardMaterial({
      color: 0x242e3b,
      roughness: 0.78,
      metalness: 0.32,
    })
  );
  const joistCount = Math.max(2, Math.min(5, Math.floor(w / 4.2)));
  for (let i = 1; i <= joistCount; i++) {
    const jx = -w * 0.5 + (w * i) / (joistCount + 1);
    const joist = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, d - 0.4), joistMat);
    joist.position.set(jx, -0.14, 0);
    roofGroup.add(joist);
  }

  const roofTex = createCorrugatedRoofTexture().clone();
  roofTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
  roofTex.needsUpdate = true;

  if (roofStyle === 'pitched') {
    const shingleMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x67788f,
        roughness: 0.80,
        metalness: 0.15,
      })
    );
    const gableTex = createClapboardSidingTexture().clone();
    gableTex.repeat.set(Math.max(1, Math.min(w, d) / 2.8), 1);
    gableTex.needsUpdate = true;
    const gableMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: gableTex,
        color: 0x91a6bd,
        roughness: 0.82,
      })
    );
    const trimMat = registerRoofMat(makeStdMat(0x46566b, 0.78, 0.12));

    const ridgeAlongX = w >= d;
    const span = ridgeAlongX ? d : w;
    const length = ridgeAlongX ? w : d;
    const pitchH = Math.min(2.1, Math.max(1.1, span * 0.24));
    const overhang = 0.45;
    const halfSpan = span * 0.5 + overhang;
    const slopeLen = Math.hypot(halfSpan, pitchH);
    const slopeAngle = Math.atan2(pitchH, halfSpan);

    const roofRig = new THREE.Group();
    if (!ridgeAlongX) roofRig.rotation.y = Math.PI / 2;
    roofGroup.add(roofRig);

    const slopeGeo = new THREE.BoxGeometry(length + overhang * 2, 0.14, slopeLen);
    const slopePos = new THREE.Mesh(slopeGeo, shingleMat);
    slopePos.position.set(0, pitchH * 0.5, halfSpan * 0.5);
    slopePos.rotation.x = slopeAngle;

    const slopeNeg = new THREE.Mesh(slopeGeo, shingleMat);
    slopeNeg.position.set(0, pitchH * 0.5, -halfSpan * 0.5);
    slopeNeg.rotation.x = -slopeAngle;

    const ridgeCap = new THREE.Mesh(
      new THREE.BoxGeometry(length + overhang * 2 + 0.08, 0.16, 0.24),
      trimMat
    );
    ridgeCap.position.y = pitchH + 0.04;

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

    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, pitchH * 0.85, 0.62),
      registerRoofMat(makeStdMat(0x7c574d, 0.86, 0.05))
    );
    chimney.position.set(length * 0.24, pitchH * 0.85, -span * 0.18);

    roofRig.add(slopePos, slopeNeg, ridgeCap, gableL, gableR, chimney);
  } else {
    // Walkable flat industrial rooftop deck + low safety parapet + tucked HVAC & vent
    const metalRoofMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x73869c,
        roughness: 0.68,
        metalness: 0.32,
      })
    );
    const parapetMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        normalMap: createConcreteNormalMap(),
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x7b8ca0,
        roughness: 0.84,
      })
    );
    const propMat = registerRoofMat(makeStdMat(0x46586e, 0.58, 0.42));

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.24), metalRoofMat);
    deck.position.y = 0.09;
    roofGroup.add(deck);

    const pH = def.rooftopWalkable ? 0.28 : 0.36;
    const pF = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, pH, 0.18), parapetMat);
    pF.position.set(0, pH * 0.5 + 0.06, d * 0.5 + 0.06);
    const pB = pF.clone();
    pB.position.z = -d * 0.5 - 0.06;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.18, pH, d + 0.32), parapetMat);
    pL.position.set(-w * 0.5 - 0.06, pH * 0.5 + 0.06, 0);
    const pR = pL.clone();
    pR.position.x = w * 0.5 + 0.06;
    roofGroup.add(pF, pB, pL, pR);

    // Keep rooftop props tucked near corners so walkable roofs have clear sniper/stealth lanes
    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(1.4, w * 0.22), 0.58, Math.min(1.1, d * 0.2)),
      propMat
    );
    hvac.position.set(w * 0.32, 0.45, -d * 0.28);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.68, 8), propMat);
    pipe.position.set(-w * 0.34, 0.50, -d * 0.28);

    roofGroup.add(hvac, pipe);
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
      interiorLight.intensity = 5.8 + (1 - clamped) * 3.4;
    },
  };
}

/**
 * Handcrafted stylized 3D modular obstacles for ALL 20 ObstacleKind values,
 * including Far Cry 3 Outpost props: 'campfire', 'alarm_post', 'armory', and 'ladder'.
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

      const normTex = isInterior ? null : createConcreteNormalMap().clone();
      if (normTex) {
        normTex.repeat.copy(tex.repeat);
        normTex.needsUpdate = true;
      }

      const wallMat = new THREE.MeshStandardMaterial({
        map: tex,
        ...(normTex ? { normalMap: normTex, normalScale: new THREE.Vector2(0.75, 0.75) } : {}),
        color: isInterior ? 0x9fb3c8 : 0xb8c6d6,
        roughness: 0.80,
        metalness: 0.06,
      });
      const capMat = makeToonMat(0x55687d);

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
      const woodTex = createWoodPlankTexture().clone();
      woodTex.repeat.set(Math.max(1, Math.max(w, d) / 2), Math.max(1, h / 2));
      woodTex.needsUpdate = true;

      const plankMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xe2b888,
        roughness: 0.84,
      });
      const braceMat = makeToonMat(0x6e4e34);
      const sandbagMat = makeToonMat(0x9e9075);
      const barrelMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x9c6850,
        roughness: 0.7,
        metalness: 0.34,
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
        const plank = new THREE.Mesh(new THREE.BoxGeometry(pSpan * 0.91, pH, thick), plankMat);
        plank.position.set(-span * 0.5 + pSpan * (i + 0.5), pH * 0.5, ((i % 2) - 0.5) * 0.035);
        plank.rotation.z = isNotch ? 0.09 : ((i % 3) - 1) * 0.03;
        rig.add(plank);
      }

      const brace1 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.96, 0.17, thick + 0.08), braceMat);
      brace1.position.set(0, h * 0.30, 0);
      const brace2 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.88, 0.16, thick + 0.08), braceMat);
      brace2.position.set(0, h * 0.70, 0);
      brace2.rotation.z = -0.09;
      rig.add(brace1, brace2);

      if (span >= 2.2) {
        const bagGeo = new THREE.CapsuleGeometry(0.11, 0.28, 4, 6);
        for (let b = 0; b < 3; b++) {
          const bag = new THREE.Mesh(bagGeo, sandbagMat);
          bag.rotation.z = Math.PI / 2;
          bag.position.set(-span * 0.32 + b * 0.34, 0.10 + (b === 1 ? 0.16 : 0), thick * 0.75 + 0.16);
          bag.rotation.y = (b - 1) * 0.14;
          rig.add(bag);
        }
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 10), barrelMat);
        drum.position.set(span * 0.34, 0.36, thick * 0.7 + 0.22);
        rig.add(drum);
      }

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
        metalness: 0.65,
      });
      const postMat = makeToonMat(0x6c8096);
      const barbMat = new THREE.MeshStandardMaterial({
        color: 0x4b5563,
        roughness: 0.45,
        metalness: 0.72,
      });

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

        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 5), postMat);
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

      // 3 taut barbed-wire strands along angled outriggers
      const strandGeo = new THREE.BoxGeometry(isAlongX ? w : 0.014, 0.014, isAlongX ? 0.014 : d);
      for (let k = 0; k < 3; k++) {
        const sOff = (k + 1) * 0.085;
        const strand = new THREE.Mesh(strandGeo, barbMat);
        strand.position.set(isAlongX ? 0 : sOff, h + 0.14 + k * 0.09, isAlongX ? sOff : 0);
        group.add(strand);
      }

      const coilCount = Math.max(4, Math.floor(span * 1.6));
      const coilGeo = new THREE.TorusGeometry(0.13, 0.009, 4, 8);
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
      const frameMat = makeToonMat(0x47596e);
      const barMat = makeToonMat(0x647a94);
      const boothMat = new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        normalMap: createConcreteNormalMap(),
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x556b84,
        roughness: 0.72,
      });
      const beaconMat = new THREE.MeshBasicMaterial({
        color: def.locked ? 0x38bdf8 : 0x4ade80,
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
      const barGeo = new THREE.CylinderGeometry(0.028, 0.028, h - 0.18, 6);
      for (let i = 0; i < barCount; i++) {
        const t = i / (barCount - 1) - 0.5;
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set(isAlongX ? t * w * 0.9 : 0, h * 0.5 + 0.04, isAlongX ? 0 : t * d * 0.9);
        gateLeaf.add(bar);
      }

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
      const boothGlassMat = new THREE.MeshStandardMaterial({
        color: 0x1a2838,
        emissive: 0xd97706,
        emissiveIntensity: 0.24,
        roughness: 0.22,
        metalness: 0.65,
      });
      const boothWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.64, 1.09),
        boothGlassMat
      );
      boothWindow.position.y = boothH * 0.68;
      const boothWindowSide = new THREE.Mesh(
        new THREE.BoxGeometry(1.09, 0.64, 0.86),
        boothGlassMat
      );
      boothWindowSide.position.y = boothH * 0.68;
      const boothSill = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.08, 1.16),
        frameMat
      );
      boothSill.position.y = boothH * 0.68 - 0.34;
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.18, 8), beaconMat);
      beacon.position.y = boothH + 0.25;
      booth.add(boothBody, boothRoof, boothWindow, boothWindowSide, boothSill, beacon);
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
        beaconMat.color.setHex(open ? 0x4ade80 : 0x38bdf8);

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
        color: 0x677c94,
        roughness: 0.5,
        metalness: 0.52,
      });
      const interiorMat = makeStdMat(0x0f1826, 0.95, 0.0);
      const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      const ventH = Math.max(0.76, Math.min(1.15, h));
      const outer = new THREE.Mesh(new THREE.BoxGeometry(w, ventH, d), ductMat);
      outer.position.y = ventH * 0.5;
      group.add(outer);

      const opening = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, ventH * 0.68, d + 0.05), interiorMat);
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
      const folTex = createFoliageTexture();
      const leafMats = [
        makeToonMat(0x4b805d, { map: folTex }),
        makeToonMat(0x3b694c, { map: folTex }),
        makeToonMat(0x5d9971, { map: folTex }),
      ];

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

          const lowPuff = new THREE.Mesh(puffGeo, leafMats[(ix + iz) % 2]);
          lowPuff.position.set(tx, h * 0.36, tz);
          lowPuff.scale.set(1.18, Math.max(0.75, (h * 0.55) / baseR), 1.15);
          lowPuff.rotation.set((seed % 5) * 0.25, seed * 0.7, 0);
          group.add(lowPuff);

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
      const steelTex = createRustedSteelTexture();
      const steelMat = new THREE.MeshStandardMaterial({
        map: steelTex,
        color: 0x70929e,
        roughness: 0.60,
        metalness: 0.35,
      });
      const ribMat = makeToonMat(0x354d58);
      const lidMat = makeToonMat(0x212936);

      const tub = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.80, d), steelMat);
      tub.position.y = h * 0.48;
      addStylizedOutline(tub, 0.018, 0x0d1524);
      group.add(tub);

      const topRim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.09, d + 0.08), ribMat);
      topRim.position.y = h * 0.86;
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h * 0.18, d * 0.36), ribMat);
      pocket.position.set(0, h * 0.52, 0);
      const vertRibL = new THREE.Mesh(new THREE.BoxGeometry(0.08, h * 0.78, d + 0.06), ribMat);
      vertRibL.position.set(-w * 0.28, h * 0.48, 0);
      const vertRibR = vertRibL.clone();
      vertRibR.position.x = w * 0.28;
      group.add(topRim, pocket, vertRibL, vertRibR);

      const lidL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.11, d + 0.10), lidMat);
      lidL.position.set(-w * 0.25, h * 0.94, 0);
      lidL.rotation.x = 0.10;
      const lidR = lidL.clone();
      lidR.position.x = w * 0.25;
      lidR.rotation.x = 0.15;
      group.add(lidL, lidR);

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
        color: 0xd4a878,
        roughness: 0.82,
      });
      const frameMat = makeToonMat(0x7c5a3a);

      const intact = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.94, d * 0.94), crateMat);
      box.position.y = h * 0.5;
      addStylizedOutline(box, 0.015, 0x0d1524);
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
      const sidingTex = createClapboardSidingTexture().clone();
      sidingTex.repeat.set(Math.max(1, w / 3.0), Math.max(1, h / 2.8));
      sidingTex.needsUpdate = true;

      const roofTex = createCorrugatedRoofTexture().clone();
      roofTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
      roofTex.needsUpdate = true;

      const facadeMat = new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: 0xa2b8cf,
        roughness: 0.80,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x62738a,
        roughness: 0.76,
      });
      const trimMat = makeToonMat(0x36465c);
      const litWinMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      const darkWinMat = makeToonMat(0x1f2e42);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
      body.position.y = h * 0.5;
      group.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.44, 0.26, d + 0.44), roofMat);
      roof.position.y = h + 0.13;
      group.add(roof);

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
      const woodTex = createWoodPlankTexture();
      const timberMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xbf976d,
        roughness: 0.84,
      });
      const darkWoodMat = makeToonMat(0x6b4e34);
      const roofMat = new THREE.MeshStandardMaterial({
        map: createCorrugatedRoofTexture(),
        color: 0x627082,
        roughness: 0.78,
      });

      const towerH = Math.max(3.8, h);
      const deckY = towerH * 0.62;
      const bw = Math.max(2.1, w);
      const bd = Math.max(2.1, d);

      const stiltGeo = new THREE.CylinderGeometry(0.10, 0.11, towerH, 8);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const stilt = new THREE.Mesh(stiltGeo, darkWoodMat);
          stilt.position.set(sx * (bw * 0.44), towerH * 0.5, sz * (bd * 0.44));
          stilt.rotation.z = sx * 0.035;
          stilt.rotation.x = -sz * 0.035;
          group.add(stilt);
        }
      }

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

      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(bw, bd) * 0.92, 1.02, 4), roofMat);
      roof.position.y = towerH + 0.45;
      roof.rotation.y = Math.PI / 4;
      group.add(roof);

      const spotlightPivot = new THREE.Object3D();
      spotlightPivot.position.set(0, deckY + 1.25, 0);
      group.add(spotlightPivot);

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.30), makeToonMat(0x2d3a4b));
      housing.position.set(0, 0, bd * 0.44);
      const lampLens = new THREE.Mesh(
        new THREE.BoxGeometry(0.30, 0.20, 0.04),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lampLens.position.set(0, 0, bd * 0.44 + 0.16);
      spotlightPivot.add(housing, lampLens);

      // Pulsing red aviation/radio mast beacon atop watchtower peak
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.95, 6), makeToonMat(0x334155));
      mast.position.set(0, towerH + 1.25, 0);
      const towerBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), towerBeaconMat);
      towerBeacon.name = '__no_outline__';
      towerBeacon.position.set(0, towerH + 1.74, 0);
      towerBeacon.userData.radioBeacon = true;
      group.add(mast, towerBeacon);

      handle.spotlightPivot = spotlightPivot;
      break;
    }

    case 'generator': {
      const yellowMat = makeToonMat(0xf5b818);
      const steelMat = makeToonMat(0x46586e);
      const grilleMat = makeToonMat(0x1b2434);
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.16, d + 0.12), steelMat);
      base.position.y = 0.08;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.84, d), yellowMat);
      body.position.y = h * 0.42 + 0.14;
      addStylizedOutline(body, 0.018, 0x0d1524);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, h * 0.45, d + 0.04), grilleMat);
      vent.position.y = h * 0.52;
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.45, 8), steelMat);
      exhaust.position.set(w * 0.32, h + 0.16, -d * 0.25);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), ledMat);
      led.name = '__no_outline__';
      led.position.set(-w * 0.28, h + 0.09, d * 0.25);

      group.add(base, body, vent, exhaust, led);

      handle.setGeneratorActive = (active: boolean) => {
        ledMat.color.setHex(active ? 0x4ade80 : 0xef4444);
      };
      break;
    }

    case 'propane': {
      const redMat = makeToonMat(0x9b2c2c);
      const stripeMat = makeToonMat(0xc99a2e);
      const brassMat = makeToonMat(0xd47e24);

      const intact = new THREE.Group();
      const radius = Math.max(0.28, Math.min(w, d) * 0.45);
      const cylH = Math.max(0.75, h * 0.75);

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, cylH, 12), redMat);
      cyl.position.y = cylH * 0.5 + 0.06;
      addStylizedOutline(cyl, 0.016, 0x0d1524);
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
        makeToonMat(0x1b212c)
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
      const vehPalette = [0x3d4d42, 0x394b5e, 0x633b33, 0x2f3540];
      const vehColor = vehPalette[Math.abs(Math.round(def.x * 7 + def.z * 13)) % vehPalette.length];
      const bodyMat = new THREE.MeshStandardMaterial({
        color: vehColor,
        roughness: 0.78,
        metalness: 0.25,
      });
      const cabinGlass = new THREE.MeshStandardMaterial({
        color: 0x111a26,
        roughness: 0.2,
        metalness: 0.65,
      });
      const tireMat = makeToonMat(0x161a22);
      const bumperMat = makeToonMat(0x3a4350);
      const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
      const hazardMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

      const isAlongZ = d >= w;
      const len = Math.max(w, d);
      const wid = Math.min(w, d);

      const rig = new THREE.Group();
      if (!isAlongZ) rig.rotation.y = Math.PI / 2;
      group.add(rig);

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.94, h * 0.46, len * 0.96), bodyMat);
      chassis.position.y = h * 0.36;
      addStylizedOutline(chassis, 0.02, 0x0d1524);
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

      const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), tailLightMat);
      tlL.position.set(wid * 0.32, h * 0.42, -len * 0.49);
      const tlR = tlL.clone();
      tlR.position.x = -wid * 0.32;

      // Blinking amber hazard lights (animated zero-alloc in LevelSession.updateObstacles)
      const hazL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.08), hazardMat);
      hazL.name = '__no_outline__';
      hazL.position.set(wid * 0.43, h * 0.42, len * 0.49);
      hazL.userData.hazardBlink = true;
      const hazR = hazL.clone();
      hazR.position.x = -wid * 0.43;
      hazR.userData.hazardBlink = true;
      const hazRearL = hazL.clone();
      hazRearL.position.set(wid * 0.43, h * 0.42, -len * 0.49);
      hazRearL.userData.hazardBlink = true;
      const hazRearR = hazL.clone();
      hazRearR.position.set(-wid * 0.43, h * 0.42, -len * 0.49);
      hazRearR.userData.hazardBlink = true;

      rig.add(
        chassis,
        cabin,
        windshield,
        frontBumper,
        rearBumper,
        hlL,
        hlR,
        tlL,
        tlR,
        hazL,
        hazR,
        hazRearL,
        hazRearR
      );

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
      const deskWood = new THREE.MeshStandardMaterial({
        map: createWoodPlankTexture(),
        color: 0xb5885e,
        roughness: 0.72,
      });
      const metalDrawer = makeToonMat(0x46586e);
      const paperMat = makeToonMat(0xeee5d3);
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });

      const deskH = Math.max(0.75, Math.min(1.05, h));
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), deskWood);
      top.position.y = deskH - 0.04;
      const drawerL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, deskH - 0.1, d * 0.88), metalDrawer);
      drawerL.position.set(-w * 0.34, (deskH - 0.1) * 0.5, 0);
      const drawerR = drawerL.clone();
      drawerR.position.x = w * 0.34;
      const modPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, deskH * 0.65, 0.06), metalDrawer);
      modPanel.position.set(0, deskH * 0.52, -d * 0.36);

      const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.06), makeToonMat(0x283446));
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
      const lockerMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x6e879e,
        roughness: 0.56,
        metalness: 0.42,
      });
      const slotMat = makeToonMat(0x1f2b3a);
      const handleMat = makeToonMat(0xdce6f2);

      const lockerH = Math.max(1.75, h);
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, lockerH, d), lockerMat);
      cabinet.position.y = lockerH * 0.5;
      addStylizedOutline(cabinet, 0.016, 0x0d1524);
      group.add(cabinet);

      const bayCount = Math.max(2, Math.min(4, Math.round(w / 0.62)));
      const bayW = w / bayCount;
      for (let i = 0; i < bayCount; i++) {
        const bx = -w * 0.5 + bayW * (i + 0.5);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.025, lockerH - 0.1, d + 0.02), slotMat);
        seam.position.set(bx - bayW * 0.48, lockerH * 0.5, 0);
        const louver = new THREE.Mesh(new THREE.BoxGeometry(bayW * 0.62, 0.16, d + 0.03), slotMat);
        louver.position.set(bx, lockerH * 0.82, 0);
        const latch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, d + 0.05), handleMat);
        latch.position.set(bx + bayW * 0.32, lockerH * 0.52, 0);
        group.add(seam, louver, latch);
      }
      break;
    }

    case 'supply_cache': {
      const caseMat = makeToonMat(0x4b6148);
      const trimMat = makeToonMat(0x283446);
      const lootGlowMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

      const cacheH = Math.max(0.7, h);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, cacheH * 0.72, d), caseMat);
      base.position.y = cacheH * 0.36;
      addStylizedOutline(base, 0.016, 0x0d1524);

      const lid = new THREE.Group();
      lid.position.set(0, cacheH * 0.72, -d * 0.46);
      const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, cacheH * 0.24, d + 0.05), trimMat);
      lidMesh.position.set(0, cacheH * 0.12, d * 0.46);
      lid.add(lidMesh);

      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, 0.09, d + 0.07), lootGlowMat);
      glowStrip.name = '__no_outline__';
      glowStrip.position.y = cacheH * 0.70;

      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.12, 8), lootGlowMat);
      beacon.name = '__no_outline__';
      beacon.position.set(0, cacheH + 0.04, 0);

      const cacheLight = new THREE.PointLight(0x4ade80, 3.0, 5.2, 1.7);
      cacheLight.position.set(0, cacheH + 0.4, 0);

      group.add(base, lid, glowStrip, beacon, cacheLight);

      handle.setDestroyed = () => {
        lid.rotation.x = -1.35;
        lootGlowMat.color.setHex(0x334155);
        beacon.visible = false;
        cacheLight.intensity = 0;
        setHighlighted(null);
      };
      break;
    }

    case 'campfire': {
      // Far Cry 3 Outpost Campfire: river stone ring, stacked charred logs, glowing embers,
      // stylized layered flame cones, and weathered wooden log benches nearby!
      const stoneMat = makeToonMat(0x6c7888);
      const logMat = makeToonMat(0x4a3322);
      const charMat = makeToonMat(0x2c2018);
      const benchMat = makeToonMat(0x7c5838);

      const stoneGeo = new THREE.DodecahedronGeometry(0.18, 0);
      const ringRadius = Math.max(0.68, Math.min(w, d) * 0.42);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const stone = new THREE.Mesh(stoneGeo, stoneMat);
        stone.position.set(Math.cos(ang) * ringRadius, 0.11, Math.sin(ang) * ringRadius);
        stone.scale.set(1.15, 0.72, 1.0);
        stone.rotation.set(i * 0.7, ang, i * 0.4);
        addStylizedOutline(stone, 0.015, 0x0d1524);
        group.add(stone);
      }

      // Glowing ember ash bed
      const emberBed = new THREE.Mesh(
        new THREE.CylinderGeometry(ringRadius * 0.85, ringRadius * 0.9, 0.08, 12),
        new THREE.MeshBasicMaterial({ color: 0xea580c })
      );
      emberBed.position.y = 0.05;
      group.add(emberBed);

      // Stacked crossed firewood logs
      const logGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.92, 8);
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(logGeo, i % 2 === 0 ? logMat : charMat);
        const a = (i / 4) * Math.PI + 0.3;
        log.position.set(Math.cos(a) * 0.08, 0.24, Math.sin(a) * 0.08);
        log.rotation.z = Math.PI * 0.38;
        log.rotation.y = a;
        group.add(log);
      }

      // Stylized multi-layered indie flame cones (outer orange + mid golden + bright core)
      const outerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.36, 0.95, 7),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
      );
      outerFlame.name = '__no_outline__';
      outerFlame.position.y = 0.56;

      const midFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.74, 7),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.94 })
      );
      midFlame.name = '__no_outline__';
      midFlame.position.set(0.06, 0.50, -0.05);
      midFlame.rotation.z = -0.12;

      const coreFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.48, 6),
        new THREE.MeshBasicMaterial({ color: 0xfef9c3 })
      );
      coreFlame.name = '__no_outline__';
      coreFlame.position.set(-0.04, 0.36, 0.04);
      group.add(outerFlame, midFlame, coreFlame);

      // Two rustic log benches positioned neatly beside the fire ring
      const benchGeo = new THREE.CylinderGeometry(0.16, 0.17, 1.35, 8);
      const bench1 = new THREE.Mesh(benchGeo, benchMat);
      bench1.rotation.z = Math.PI / 2;
      bench1.position.set(0, 0.18, ringRadius + 0.85);
      addStylizedOutline(bench1, 0.016, 0x0d1524);

      const bench2 = new THREE.Mesh(benchGeo, benchMat);
      bench2.rotation.x = Math.PI / 2;
      bench2.position.set(-(ringRadius + 0.88), 0.18, -0.1);
      addStylizedOutline(bench2, 0.016, 0x0d1524);
      group.add(bench1, bench2);
      break;
    }

    case 'alarm_post': {
      // Far Cry 3 Outpost Alarm Post: tall steel pole, yellow/red control panel, megaphone horns,
      // and bright crimson siren beacon (disables cleanly on setGeneratorActive(false) / setDestroyed())!
      const poleMat = makeToonMat(0x526378);
      const boxYellow = makeToonMat(0xeab308);
      const boxRed = makeToonMat(0xdc2626);
      const hornMat = makeToonMat(0xdbe4ef);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

      const poleH = Math.max(3.4, h);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 8), poleMat);
      base.position.y = 0.12;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, poleH, 8), poleMat);
      pole.position.y = poleH * 0.5;
      addStylizedOutline(pole, 0.016, 0x0d1524);

      // Waist-height yellow/red alarm switch box
      const ctrlBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.30), boxYellow);
      ctrlBox.position.set(0, 1.25, 0.16);
      addStylizedOutline(ctrlBox, 0.016, 0x0d1524);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.32), boxRed);
      stripe.position.set(0, 1.44, 0.16);
      const lever = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.16, 4, 6), boxRed);
      lever.position.set(0.26, 1.25, 0.16);
      lever.rotation.z = -0.35;

      // Twin megaphone siren horns at top of pole
      const hornGeo = new THREE.ConeGeometry(0.20, 0.42, 10, 1, true);
      const hornL = new THREE.Mesh(hornGeo, hornMat);
      hornL.position.set(-0.24, poleH - 0.35, 0);
      hornL.rotation.z = -Math.PI * 0.42;
      const hornR = new THREE.Mesh(hornGeo, hornMat);
      hornR.position.set(0.24, poleH - 0.35, 0);
      hornR.rotation.z = Math.PI * 0.42;

      // Crimson beacon dome + subtle red glow
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), beaconMat);
      beacon.name = '__no_outline__';
      beacon.position.y = poleH + 0.14;
      beacon.userData.radioBeacon = true;
      const alarmGlow = new THREE.PointLight(0xef4444, 4.2, 6.5, 1.6);
      alarmGlow.position.y = poleH + 0.22;

      group.add(base, pole, ctrlBox, stripe, lever, hornL, hornR, beacon, alarmGlow);

      const disableAlarm = () => {
        beaconMat.color.setHex(0x334155);
        alarmGlow.intensity = 0;
        lever.rotation.z = -2.4;
        setHighlighted(null);
      };

      handle.setGeneratorActive = (active: boolean) => {
        if (!active) {
          disableAlarm();
        } else {
          beaconMat.color.setHex(0xef4444);
          alarmGlow.intensity = 4.2;
          lever.rotation.z = -0.35;
        }
      };
      handle.setDestroyed = disableAlarm;
      break;
    }

    case 'armory': {
      // Far Cry 3 Outpost Armory: military olive ammo-cage / weapon locker with hazard stripes,
      // racked rifle silhouettes inside, and glowing amber/emerald loot beacon!
      const oliveMat = makeToonMat(0x4a5d42);
      const cageMat = makeToonMat(0x283444);
      const hazardMat = makeToonMat(0xf59e0b);
      const gunMat = makeToonMat(0x181f29);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

      const armH = Math.max(1.85, h);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, armH, d * 0.72), oliveMat);
      body.position.set(0, armH * 0.5, -d * 0.14);
      addStylizedOutline(body, 0.018, 0x0d1524);

      const header = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08), cageMat);
      header.position.y = armH - 0.08;
      const hazBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.10, 0.10, d + 0.10), hazardMat);
      hazBand.position.y = armH - 0.22;

      // Racked rifle silhouettes visible on front face
      const rifleCount = Math.max(2, Math.min(4, Math.floor(w * 2)));
      for (let i = 0; i < rifleCount; i++) {
        const rx = rifleCount === 1 ? 0 : (i / (rifleCount - 1) - 0.5) * (w * 0.65);
        const rifle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, armH * 0.56, 6), gunMat);
        rifle.position.set(rx, armH * 0.45, d * 0.26);
        group.add(rifle);
      }

      // Vertical front cage bars
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, armH * 0.78, 5), cageMat);
        bar.position.set((i / 2) * (w * 0.44), armH * 0.44, d * 0.44);
        group.add(bar);
      }

      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 8), beaconMat);
      beacon.name = '__no_outline__';
      beacon.position.y = armH + 0.09;
      const glow = new THREE.PointLight(0xf59e0b, 3.6, 6.0, 1.6);
      glow.position.set(0, armH + 0.35, 0.3);

      group.add(body, header, hazBand, beacon, glow);

      handle.setDestroyed = () => {
        beaconMat.color.setHex(0x4ade80);
        glow.color.setHex(0x4ade80);
        glow.intensity = 1.2;
        setHighlighted(null);
      };
      break;
    }

    case 'ladder': {
      // Crisp weathered metal rung ladder leaning cleanly up against watchtowers & walkable rooftops!
      const railMat = makeToonMat(0x889bb0);
      const rungMat = makeToonMat(0xb8c8da);

      const ladH = Math.max(2.6, def.climbTargetY ?? h);
      const ladW = Math.max(0.55, Math.min(0.85, w));

      const ladderGroup = new THREE.Group();
      // Slight lean angle against structure wall
      ladderGroup.rotation.x = -0.09;
      group.add(ladderGroup);

      const railGeo = new THREE.CylinderGeometry(0.032, 0.032, ladH + 0.35, 6);
      const railL = new THREE.Mesh(railGeo, railMat);
      railL.position.set(-ladW * 0.46, (ladH + 0.2) * 0.5, 0);
      const railR = railL.clone();
      railR.position.x = ladW * 0.46;
      addStylizedOutline(railL, 0.012, 0x0d1524);
      addStylizedOutline(railR, 0.012, 0x0d1524);
      ladderGroup.add(railL, railR);

      const rungCount = Math.max(6, Math.round(ladH / 0.38));
      const rungGeo = new THREE.CylinderGeometry(0.022, 0.022, ladW * 0.92, 6);
      for (let i = 0; i < rungCount; i++) {
        const rung = new THREE.Mesh(rungGeo, rungMat);
        rung.rotation.z = Math.PI / 2;
        rung.position.set(0, 0.32 + i * ((ladH - 0.35) / Math.max(1, rungCount - 1)), 0);
        ladderGroup.add(rung);
      }

      // Subtle glowing upward chevron cue at base so verticality is immediately readable
      const chevronMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.24, 3), chevronMat);
      chevron.name = '__no_outline__';
      chevron.position.set(0, 0.48, 0.24);
      group.add(chevron);
      break;
    }

    case 'lamp_pole': {
      // Sodium streetlamp inspired by ethanplusai/zombies/src/level/props/lamp.js
      const footMat = makeStdMat(0xd99b26, 0.72, 0.1);
      const galvMat = makeStdMat(0x7c8a96, 0.44, 0.68);
      const lensMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      const poleH = Math.max(5.8, h || 6.8);
      const reach = 1.65;

      const footing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.52, 10), footMat);
      footing.position.y = 0.26;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.08, 10), galvMat);
      collar.position.y = 0.54;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.11, poleH - 0.58, 10), galvMat);
      shaft.position.y = 0.58 + (poleH - 0.58) * 0.5;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, reach, 7), galvMat);
      arm.rotation.z = Math.PI * 0.5 - 0.12;
      arm.position.set(reach * 0.48, poleH + 0.08, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.32), galvMat);
      head.position.set(reach, poleH + 0.12, 0);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.22), lensMat);
      lens.name = '__no_outline__';
      lens.position.set(reach, poleH + 0.02, 0);

      // Soft warm sodium glow pool on the ground beneath the lantern
      const poolGeo = new THREE.CircleGeometry(4.4, 24);
      poolGeo.rotateX(-Math.PI * 0.5);
      const poolMat = new THREE.MeshBasicMaterial({
        color: 0xffa63d,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.name = '__no_outline__';
      pool.position.set(reach * 0.92, 0.04, 0);

      // Soft additive volumetric sodium light shaft cone (toggles off on shoot-out / blackout!)
      const shaftGeo = new THREE.ConeGeometry(2.6, poleH, 16, 1, true);
      const shaftMat = new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.085,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const lightShaft = new THREE.Mesh(shaftGeo, shaftMat);
      lightShaft.name = '__no_outline__';
      lightShaft.position.set(reach * 0.96, poleH * 0.5, 0);

      group.add(footing, collar, shaft, arm, head, lens, pool, lightShaft);

      const setLampLit = (lit: boolean) => {
        lensMat.color.setHex(lit ? 0xffb347 : 0x262d38);
        pool.visible = lit;
        lightShaft.visible = lit;
      };
      handle.setGeneratorActive = setLampLit;
      handle.setDestroyed = () => setLampLit(false);
      break;
    }

    case 'barrier': {
      // Authentic tapered highway concrete Jersey barrier with corner amber reflectors
      const concMat = new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        normalMap: createConcreteNormalMap(),
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x9aa6b4,
        roughness: 0.88,
        metalness: 0.04,
      });
      const darkBaseMat = makeStdMat(0x525d6b, 0.92, 0.04);
      const reflectorMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0x92400e,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      });

      const bh = Math.max(0.95, Math.min(1.16, h || 1.05));
      const alongX = w >= d;
      const span = alongX ? w : d;
      const thick = Math.max(0.64, alongX ? d : w);
      const halfT = thick * 0.5;

      // Cross-section profile (classic sloped New Jersey barrier!)
      const profile = new THREE.Shape();
      profile.moveTo(-halfT, 0);
      profile.lineTo(halfT, 0);
      profile.lineTo(halfT, bh * 0.14);
      profile.lineTo(halfT * 0.48, bh * 0.38);
      profile.lineTo(halfT * 0.32, bh);
      profile.lineTo(-halfT * 0.32, bh);
      profile.lineTo(-halfT * 0.48, bh * 0.38);
      profile.lineTo(-halfT, bh * 0.14);
      profile.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(profile, {
        depth: span,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      extrudeGeo.translate(0, 0, -span * 0.5);
      if (alongX) {
        extrudeGeo.rotateY(Math.PI * 0.5);
      }

      const body = new THREE.Mesh(extrudeGeo, concMat);
      // Recessed lifting slots near bottom foot
      const slotW = alongX ? 0.36 : thick + 0.03;
      const slotD = alongX ? thick + 0.03 : 0.36;
      const slotL = new THREE.Mesh(new THREE.BoxGeometry(slotW, 0.11, slotD), darkBaseMat);
      const slotR = slotL.clone();
      if (alongX) {
        slotL.position.set(-span * 0.28, 0.06, 0);
        slotR.position.set(span * 0.28, 0.06, 0);
      } else {
        slotL.position.set(0, 0.06, -span * 0.28);
        slotR.position.set(0, 0.06, span * 0.28);
      }

      // Subtle reflective amber tabs near top corners (both sides)
      const refW = alongX ? 0.28 : halfT * 0.7 + 0.04;
      const refD = alongX ? halfT * 0.7 + 0.04 : 0.28;
      const ref1 = new THREE.Mesh(new THREE.BoxGeometry(refW, 0.09, refD), reflectorMat);
      const ref2 = ref1.clone();
      if (alongX) {
        ref1.position.set(-span * 0.36, bh * 0.84, 0);
        ref2.position.set(span * 0.36, bh * 0.84, 0);
      } else {
        ref1.position.set(0, bh * 0.84, -span * 0.36);
        ref2.position.set(0, bh * 0.84, span * 0.36);
      }

      group.add(body, slotL, slotR, ref1, ref2);
      break;
    }

    case 'feral_cage': {
      // Far Cry 3-style military holding pen trapping a restless feral zombie!
      // Shoot the amber padlock, interact (UNLOCK CAGE), or smash with Bruce / C4!
      const frameMat = makeToonMat(0x3a4654);
      const barMat = makeToonMat(0x64748b);
      const warnMat = makeToonMat(0xf59e0b);
      const lockMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const ch = Math.max(2.1, h || 2.2);

      // Steel corner posts + top & bottom frame
      const postGeo = new THREE.BoxGeometry(0.11, ch, 0.11);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(postGeo, frameMat);
          post.position.set(sx * (w * 0.46), ch * 0.5, sz * (d * 0.46));
          addStylizedOutline(post, 0.014, 0x0d1524);
          group.add(post);
        }
      }
      const roofPlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.1, d + 0.12), frameMat);
      roofPlate.position.y = ch + 0.03;
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.08, d + 0.1), makeToonMat(0x232b36));
      basePlate.position.y = 0.04;
      const hazBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.12, d + 0.14), warnMat);
      hazBand.position.y = ch - 0.12;
      group.add(roofPlate, basePlate, hazBand);

      // Side & back vertical iron bars
      const barGeo = new THREE.CylinderGeometry(0.025, 0.025, ch, 6);
      for (let i = -2; i <= 2; i++) {
        const bx = (i / 2) * (w * 0.38);
        const backBar = new THREE.Mesh(barGeo, barMat);
        backBar.position.set(bx, ch * 0.5, -d * 0.46);
        group.add(backBar);
      }
      for (let i = -1; i <= 1; i++) {
        const bz = i * (d * 0.28);
        for (const sx of [-1, 1]) {
          const sBar = new THREE.Mesh(barGeo, barMat);
          sBar.position.set(sx * (w * 0.46), ch * 0.5, bz);
          group.add(sBar);
        }
      }

      // Hinged front door with bright shootable amber padlock
      const doorPivot = new THREE.Group();
      doorPivot.position.set(-w * 0.46, 0, d * 0.46);
      for (let i = 0; i < 4; i++) {
        const dBar = new THREE.Mesh(barGeo, barMat);
        dBar.position.set(w * 0.16 + i * (w * 0.2), ch * 0.5, 0);
        doorPivot.add(dBar);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.08, 0.06), frameMat);
      cross.position.set(w * 0.45, ch * 0.52, 0);
      const padlock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.14), lockMat);
      padlock.name = '__no_outline__';
      padlock.position.set(w * 0.84, ch * 0.52, 0.08);
      const lockBeacon = new THREE.PointLight(0xfacc15, 2.2, 4.2, 1.8);
      lockBeacon.position.set(w * 0.84, ch * 0.65, 0.35);
      doorPivot.add(cross, padlock, lockBeacon);
      group.add(doorPivot);

      // Restless captive feral silhouette inside (hidden once gate opens)
      const captive = new THREE.Group();
      const cSkin = makeToonMat(0x7c8f78);
      const cRag = makeToonMat(0x4b5563);
      const cTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 8), cRag);
      cTorso.position.set(0, 0.95, 0);
      cTorso.rotation.x = 0.28;
      const cHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), cSkin);
      cHead.position.set(0, 1.38, 0.14);
      const cEyeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const cEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), cEyeMat);
      cEyeL.position.set(0.06, 1.4, 0.27);
      const cEyeR = cEyeL.clone();
      cEyeR.position.x = -0.06;
      captive.add(cTorso, cHead, cEyeL, cEyeR);
      captive.userData.captiveSway = true;
      group.add(captive);

      const openCage = (open: boolean) => {
        doorPivot.rotation.y = open ? -1.85 : 0;
        padlock.visible = !open;
        lockBeacon.intensity = open ? 0 : 2.2;
        captive.visible = !open;
        if (open) setHighlighted(null);
      };
      handle.setGateOpen = openCage;
      handle.setDestroyed = () => openCage(true);
      break;
    }

    case 'oil_slick': {
      // Iridescent dark fuel puddle + pre-allocated flickering flame cones (ZERO alloc on ignite!)
      const rad = Math.max(1.4, Math.max(w, d) * 0.5);
      const puddleGeo = new THREE.CircleGeometry(rad, 18);
      puddleGeo.rotateX(-Math.PI * 0.5);
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x161926,
        emissive: 0x1e293b,
        emissiveIntensity: 0.35,
        roughness: 0.12,
        metalness: 0.85,
        transparent: true,
        opacity: 0.92,
      });
      const puddle = new THREE.Mesh(puddleGeo, puddleMat);
      puddle.name = '__no_outline__';
      puddle.position.y = 0.035;

      // Subtle oily iridescent rainbow sheen ring
      const sheenGeo = new THREE.RingGeometry(rad * 0.55, rad * 0.85, 18);
      sheenGeo.rotateX(-Math.PI * 0.5);
      const sheenMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const sheen = new THREE.Mesh(sheenGeo, sheenMat);
      sheen.name = '__no_outline__';
      sheen.position.y = 0.04;

      // Red leaky jerrycan prop at edge so players instantly read "SHOOTABLE FUEL!"
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.18), makeToonMat(0xdc2626));
      can.position.set(rad * 0.45, 0.19, -rad * 0.35);
      can.rotation.z = 0.35;
      addStylizedOutline(can, 0.012, 0x0d1524);

      // Pre-allocated fire cluster (visible only while ignited via setGeneratorActive(true)!)
      const fireGroup = new THREE.Group();
      fireGroup.visible = false;
      fireGroup.userData.oilFireGroup = true;
      const outerFlameMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      });
      const innerFlameMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const flamePts = [
        [0, 0],
        [rad * 0.42, rad * 0.2],
        [-rad * 0.38, rad * 0.28],
        [rad * 0.15, -rad * 0.42],
        [-rad * 0.35, -rad * 0.3],
      ];
      for (const [fx, fz] of flamePts) {
        const fOuter = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.25, 6), outerFlameMat);
        fOuter.name = '__no_outline__';
        fOuter.position.set(fx, 0.62, fz);
        const fInner = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.82, 5), innerFlameMat);
        fInner.name = '__no_outline__';
        fInner.position.set(fx, 0.44, fz);
        fireGroup.add(fOuter, fInner);
      }
      const fireLight = new THREE.PointLight(0xf97316, 4.8, rad * 3.8, 1.5);
      fireLight.position.y = 1.1;
      fireGroup.add(fireLight);

      group.add(puddle, sheen, can, fireGroup);

      handle.setGeneratorActive = (lit: boolean) => {
        fireGroup.visible = lit;
        if (lit) {
          sheenMat.color.setHex(0xf97316);
          sheenMat.opacity = 0.28;
        } else {
          sheenMat.color.setHex(0x38bdf8);
          sheenMat.opacity = 0.14;
        }
      };
      handle.setDestroyed = () => {
        fireGroup.visible = false;
        puddleMat.color.setHex(0x0c0e14);
        sheenMat.opacity = 0.04;
        setHighlighted(null);
      };
      break;
    }
  }

  enableShadows(group);
  return handle;
}
