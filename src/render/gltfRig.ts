import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HumanArchetype, WeaponId, ZombieClass } from '../types';
import type { AnimatedRig, RigAnimState } from './models';

const SOLDIER_PATH = './models/Soldier.glb';
const loader = new GLTFLoader();
let soldierPromise: Promise<GLTF | null> | null = null;

function loadSoldierTemplate(): Promise<GLTF | null> {
  if (soldierPromise) return soldierPromise;
  soldierPromise = loader
    .loadAsync(SOLDIER_PATH)
    .then((gltf) => {
      // Apply crisp PSX nearest-neighbor texture grit to source textures once
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (std.map) {
              std.map.magFilter = THREE.NearestFilter;
              std.map.minFilter = THREE.NearestMipmapLinearFilter;
              std.map.needsUpdate = true;
            }
          }
        }
      });
      return gltf;
    })
    .catch((err) => {
      console.warn('[gltfRig] Failed to load Soldier.glb:', err);
      return null;
    });
  return soldierPromise;
}

/** Kick off background preloading of the realistic Mixamo Soldier.glb rig on startup. */
export function preloadCharacterModels(): void {
  void loadSoldierTemplate();
}

export interface RigVisualSpec {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  bodyTintHex: number;
  bodyTintStrength: number;
  visorHex: number;
  visorEmissiveIntensity: number;
  isLegless?: boolean;
  isZombie?: boolean;
  hunchRad?: number;
  accessory?: 'rucksack' | 'pauldrons' | 'rifle' | 'shotgun' | 'volatile_tank' | 'saboteur_pack' | 'none';
}

function pickSoldierClip(clips: THREE.AnimationClip[], state: RigAnimState, speed: number): THREE.AnimationClip | null {
  let desired = 'Idle';
  if (state === 'sprint' || (state === 'move' && speed > 4.6) || state === 'dive') {
    desired = 'Run';
  } else if (state === 'move' || (state === 'crouch' && speed > 0.25) || state === 'climb') {
    desired = 'Walk';
  } else if (state === 'idle' || state === 'crouch' || state === 'aim' || state === 'warm_hands' || state === 'attack' || state === 'jump' || state === 'injured' || state === 'infected' || state === 'dead') {
    desired = 'Idle';
  }
  return clips.find((c) => c.name === desired) ?? clips[0] ?? null;
}

/**
 * Wraps an existing AnimatedRig so it renders immediately, then seamlessly swaps
 * into the mature, realistic-proportion PSX-styled Mixamo Soldier.glb skeleton.
 */
export function wrapWithRiggedGLB(fallback: AnimatedRig, spec: RigVisualSpec): AnimatedRig {
  const root = fallback.group;
  const fallbackChildren = [...root.children];

  let wrapper: THREE.Group | null = null;
  let glbRoot: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let clips: THREE.AnimationClip[] = [];
  let activeAction: THREE.AnimationAction | null = null;
  let activeClipName = '';
  let currentHighlight: number | null = null;
  let currentWeapon: WeaponId = 'none';

  let spineBone: THREE.Object3D | null = null;
  let leftUpLeg: THREE.Object3D | null = null;
  let rightUpLeg: THREE.Object3D | null = null;

  const bodyMats: { mat: THREE.MeshStandardMaterial; baseEmissive: THREE.Color; baseEmissiveInt: number }[] = [];
  let visorMat: THREE.MeshStandardMaterial | null = null;
  let weaponAttachment: THREE.Group | null = null;
  let infectedGlowRing: THREE.Mesh | null = null;

  void loadSoldierTemplate().then((gltf) => {
    if (!gltf) return;

    const clone = SkeletonUtils.clone(gltf.scene);
    // Soldier.glb natively faces -Z; rotate 180 deg so forward aligns with +Z
    clone.rotation.y = Math.PI;
    clone.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);

    const bodyTint = new THREE.Color(spec.bodyTintHex);
    const visorColor = new THREE.Color(spec.visorHex);

    clone.traverse((obj) => {
      const n = obj.name || '';
      if (n === 'mixamorig:Spine' || n === 'mixamorig:Spine1') {
        if (!spineBone) spineBone = obj;
      } else if (n === 'mixamorig:LeftUpLeg') {
        leftUpLeg = obj;
      } else if (n === 'mixamorig:RightUpLeg') {
        rightUpLeg = obj;
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const newMats = srcMats.map((m) => {
          const cloned = m.clone() as THREE.MeshStandardMaterial;
          const isVisor = (cloned.name || '').toLowerCase().includes('visor') || n.toLowerCase().includes('visor');
          if (isVisor) {
            cloned.color.copy(visorColor);
            cloned.emissive.copy(visorColor);
            cloned.emissiveIntensity = spec.visorEmissiveIntensity;
            cloned.roughness = 0.25;
            cloned.metalness = 0.4;
            visorMat = cloned;
          } else {
            cloned.color.lerp(bodyTint, spec.bodyTintStrength);
            cloned.roughness = 0.86; // matte PSX tactical grit
            cloned.metalness = 0.08;
            bodyMats.push({
              mat: cloned,
              baseEmissive: cloned.emissive ? cloned.emissive.clone() : new THREE.Color(0),
              baseEmissiveInt: cloned.emissiveIntensity ?? 0,
            });
          }
          return cloned;
        });
        mesh.material = Array.isArray(mesh.material) ? newMats : newMats[0];
      }
    });

    // Attach modern firearm silhouette
    weaponAttachment = new THREE.Group();
    weaponAttachment.position.set(0.24 * spec.scaleX, 1.18 * spec.scaleY, 0.32 * spec.scaleZ);
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.4, metalness: 0.72 });
    const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.095, 0.36), gunMat);
    pistol.name = 'az_pistol';
    pistol.visible = false;
    const shotgun = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.11, 0.68), gunMat);
    shotgun.name = 'az_shotgun';
    shotgun.visible = false;
    weaponAttachment.add(pistol, shotgun);

    // Bio-infection ground pulse ring (visible when downed & infected)
    const ringGeo = new THREE.RingGeometry(0.45, 0.62, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    infectedGlowRing = new THREE.Mesh(ringGeo, ringMat);
    infectedGlowRing.position.y = 0.06;
    infectedGlowRing.visible = false;
    root.add(infectedGlowRing);

    wrapper = new THREE.Group();
    wrapper.add(clone);
    wrapper.add(weaponAttachment);

    // Role silhouette accessories (attached in clean 1m wrapper space — zero Mixamo cm-scale issues!)
    if (spec.accessory === 'rucksack') {
      const packMat = new THREE.MeshStandardMaterial({ color: 0x3b4d36, roughness: 0.9, metalness: 0.05 });
      const strapMat = new THREE.MeshStandardMaterial({ color: 0x222921, roughness: 0.85 });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.18), packMat);
      pack.position.set(0, 1.24 * spec.scaleY, -0.22 * spec.scaleZ);
      pack.castShadow = true;
      const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.34, 8), strapMat);
      bedroll.rotation.z = Math.PI / 2;
      bedroll.position.set(0, 1.48 * spec.scaleY, -0.21 * spec.scaleZ);
      wrapper.add(pack, bedroll);
    } else if (spec.accessory === 'pauldrons') {
      const ironMat = new THREE.MeshStandardMaterial({ color: 0x232a32, roughness: 0.55, metalness: 0.65 });
      const pGeo = new THREE.BoxGeometry(0.28, 0.24, 0.34);
      const pL = new THREE.Mesh(pGeo, ironMat);
      pL.position.set(-0.34 * spec.scaleX, 1.38 * spec.scaleY, 0.04 * spec.scaleZ);
      pL.rotation.z = 0.25;
      pL.castShadow = true;
      const pR = pL.clone();
      pR.position.x = 0.34 * spec.scaleX;
      pR.rotation.z = -0.25;
      wrapper.add(pL, pR);
    } else if (spec.accessory === 'rifle' || spec.accessory === 'shotgun') {
      const isRifle = spec.accessory === 'rifle';
      const heldBarrel = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.085, isRifle ? 0.72 : 0.62),
        gunMat
      );
      heldBarrel.position.set(0.26 * spec.scaleX, 1.18 * spec.scaleY, 0.36 * spec.scaleZ);
      heldBarrel.castShadow = true;
      wrapper.add(heldBarrel);
    } else if (spec.accessory === 'volatile_tank') {
      const tankMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0xef4444,
        emissiveIntensity: 1.45,
        roughness: 0.32,
        metalness: 0.25,
      });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.5, metalness: 0.7 });
      const cylGeo = new THREE.CylinderGeometry(0.12, 0.13, 0.44, 10);
      const tL = new THREE.Mesh(cylGeo, tankMat);
      tL.position.set(-0.11 * spec.scaleX, 1.24 * spec.scaleY, -0.22 * spec.scaleZ);
      const tR = new THREE.Mesh(cylGeo, tankMat);
      tR.position.set(0.11 * spec.scaleX, 1.24 * spec.scaleY, -0.22 * spec.scaleZ);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.26), capMat);
      band.position.set(0, 1.24 * spec.scaleY, -0.2 * spec.scaleZ);
      wrapper.add(tL, tR, band);
    } else if (spec.accessory === 'saboteur_pack') {
      const packMat = new THREE.MeshStandardMaterial({ color: 0x2a243d, roughness: 0.75, metalness: 0.2 });
      const glowMat = new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x8b5cf6,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.15), packMat);
      pack.position.set(0, 1.16 * spec.scaleY, -0.2 * spec.scaleZ);
      const node = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), glowMat);
      node.position.set(0, 1.24 * spec.scaleY, -0.28 * spec.scaleZ);
      wrapper.add(pack, node);
    }

    // Hide procedural fallback body meshes, keep floating health bars & flashlight origin
    for (const child of fallbackChildren) {
      const keep =
        child === fallback.flashlightOrigin ||
        child.name === 'health_bar' ||
        child.userData?.keepWithGLB === true ||
        (child.position.y > 1.85 && child.children.length <= 3);
      if (!keep) {
        child.visible = false;
      }
    }

    root.add(wrapper);
    glbRoot = clone;
    mixer = new THREE.AnimationMixer(clone);
    clips = gltf.animations;

    const idleClip = pickSoldierClip(clips, 'idle', 0);
    if (idleClip) {
      activeAction = mixer.clipAction(idleClip);
      activeAction.play();
      activeClipName = idleClip.name;
    }

    applyHighlight(currentHighlight);
    applyWeapon(currentWeapon);
  });

  function applyHighlight(colorHex: number | null): void {
    currentHighlight = colorHex;
    for (const entry of bodyMats) {
      if (colorHex !== null) {
        entry.mat.emissive.setHex(colorHex);
        entry.mat.emissiveIntensity = 0.52;
      } else {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = entry.baseEmissiveInt;
      }
    }
  }

  function applyWeapon(weapon: WeaponId): void {
    currentWeapon = weapon;
    if (!weaponAttachment) return;
    const p = weaponAttachment.getObjectByName('az_pistol');
    const s = weaponAttachment.getObjectByName('az_shotgun');
    if (p) p.visible = weapon === 'pistol';
    if (s) s.visible = weapon === 'shotgun';
  }

  let curOffsetY = 0;
  let curPitch = 0;

  return {
    group: root,
    flashlightOrigin: fallback.flashlightOrigin,
    update(dt: number, speed: number, state: RigAnimState, time: number): void {
      if (!wrapper || !glbRoot || !mixer) {
        fallback.update(dt, speed, state, time);
        return;
      }

      const clip = pickSoldierClip(clips, state, speed);
      if (clip && clip.name !== activeClipName) {
        const nextAction = mixer.clipAction(clip);
        nextAction.reset();
        nextAction.setLoop(THREE.LoopRepeat, Infinity);
        nextAction.play();
        if (activeAction) {
          activeAction.crossFadeTo(nextAction, 0.16, true);
        }
        activeAction = nextAction;
        activeClipName = clip.name;
      }

      if (activeAction) {
        if (state === 'dead' || state === 'infected') {
          activeAction.timeScale = 0.0;
        } else if (state === 'sprint') {
          activeAction.timeScale = 1.2;
        } else if (state === 'crouch') {
          activeAction.timeScale = speed > 0.25 ? 1.0 : 0.45;
        } else if (state === 'move') {
          activeAction.timeScale = Math.max(0.7, Math.min(1.45, speed / 3.8));
        } else {
          activeAction.timeScale = 0.85;
        }
      }

      mixer.update(dt);

      // Legless Crawler: collapse Mixamo leg bones cleanly every frame after mixer update
      if (spec.isLegless) {
        if (leftUpLeg) leftUpLeg.scale.setScalar(0.001);
        if (rightUpLeg) rightUpLeg.scale.setScalar(0.001);
      }

      // Procedural spine hunch for zombies / stealth crouch / bite lunge
      if (spineBone) {
        const extraHunch =
          spec.isLegless
            ? 0.25
            : state === 'crouch'
              ? 0.44
              : state === 'attack'
                ? 0.55 + Math.sin(time * 26) * 0.18
                : spec.hunchRad ?? 0;
        spineBone.rotation.x += extraHunch;
      }

      // Posture height & pitch
      const targetY =
        spec.isLegless
          ? -0.68 * spec.scaleY
          : state === 'dead'
            ? 0.14
            : state === 'infected'
              ? 0.16
              : state === 'dive'
                ? 0.28
                : state === 'crouch'
                  ? -0.32
                  : 0;

      const targetPitch =
        spec.isLegless
          ? 1.18 + Math.sin(time * 7.5) * 0.08
          : state === 'dead' || state === 'infected'
            ? -Math.PI * 0.48
            : state === 'dive'
              ? 1.12
              : state === 'crouch'
                ? 0.14
                : state === 'attack'
                  ? 0.22
                  : 0;

      const lerpAlpha = Math.min(1, dt * 13);
      curOffsetY += (targetY - curOffsetY) * lerpAlpha;
      curPitch += (targetPitch - curPitch) * lerpAlpha;
      wrapper.position.y = curOffsetY;
      wrapper.rotation.x = curPitch;

      if (visorMat) {
        visorMat.emissiveIntensity =
          state === 'dead' ? 0.0 : state === 'infected' ? 0.9 + Math.sin(time * 6) * 0.4 : spec.visorEmissiveIntensity;
      }

      if (infectedGlowRing) {
        infectedGlowRing.visible = state === 'infected';
        if (state === 'infected') {
          infectedGlowRing.scale.setScalar(0.92 + Math.sin(time * 5.0) * 0.12);
        }
      }
    },
    setWeapon(weapon: WeaponId): void {
      fallback.setWeapon?.(weapon);
      applyWeapon(weapon);
    },
    setFlashlightColor(hex: number, intensity?: number): void {
      fallback.setFlashlightColor?.(hex, intensity);
    },
    setHighlighted(colorHex: number | null): void {
      fallback.setHighlighted?.(colorHex);
      applyHighlight(colorHex);
    },
    setHealthBar(ratio: number, visible: boolean): void {
      fallback.setHealthBar?.(ratio, visible);
    },
  };
}

export function getAlphaZRigSpec(): RigVisualSpec {
  return {
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    bodyTintHex: 0x5b7552,
    bodyTintStrength: 0.72,
    visorHex: 0x34d399,
    visorEmissiveIntensity: 1.6,
    isZombie: false,
    accessory: 'rucksack',
  };
}

export function getCoopPartnerRigSpec(): RigVisualSpec {
  return {
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    bodyTintHex: 0x3b6376,
    bodyTintStrength: 0.78,
    visorHex: 0x38bdf8,
    visorEmissiveIntensity: 1.8,
    isZombie: false,
    accessory: 'rucksack',
  };
}

export function getZombieRigSpec(zClass: ZombieClass): RigVisualSpec {
  if (zClass === 'brute') {
    return {
      scaleX: 1.38,
      scaleY: 1.24,
      scaleZ: 1.34,
      bodyTintHex: 0x3f5442,
      bodyTintStrength: 0.8,
      visorHex: 0xf59e0b,
      visorEmissiveIntensity: 1.45,
      isZombie: true,
      hunchRad: 0.36,
      accessory: 'pauldrons',
    };
  }
  if (zClass === 'crawler') {
    return {
      scaleX: 0.96,
      scaleY: 0.96,
      scaleZ: 0.96,
      bodyTintHex: 0x366963,
      bodyTintStrength: 0.78,
      visorHex: 0x38bdf8,
      visorEmissiveIntensity: 1.3,
      isLegless: true,
      isZombie: true,
    };
  }
  if (zClass === 'skittish') {
    return {
      scaleX: 0.86,
      scaleY: 0.88,
      scaleZ: 0.86,
      bodyTintHex: 0x453b66,
      bodyTintStrength: 0.84,
      visorHex: 0xa78bfa,
      visorEmissiveIntensity: 1.55,
      isZombie: true,
      hunchRad: 0.44,
      accessory: 'saboteur_pack',
    };
  }
  if (zClass === 'kamikaze') {
    return {
      scaleX: 1.12,
      scaleY: 1.02,
      scaleZ: 1.12,
      bodyTintHex: 0x7a2b2b,
      bodyTintStrength: 0.85,
      visorHex: 0xef4444,
      visorEmissiveIntensity: 1.9,
      isZombie: true,
      hunchRad: 0.34,
      accessory: 'volatile_tank',
    };
  }
  return {
    scaleX: 0.96,
    scaleY: 0.98,
    scaleZ: 0.96,
    bodyTintHex: 0x4b7050,
    bodyTintStrength: 0.78,
    visorHex: 0x4ade80,
    visorEmissiveIntensity: 1.2,
    isZombie: true,
    hunchRad: 0.32,
  };
}

let civColorIdx = 0;
const CIV_TINTS = [0xc96444, 0x2e8580, 0xc99438, 0x944862];

export function getHumanRigSpec(archetype: HumanArchetype): RigVisualSpec {
  switch (archetype) {
    case 'civilian': {
      const tint = CIV_TINTS[civColorIdx++ % CIV_TINTS.length];
      return {
        scaleX: 0.94,
        scaleY: 0.95,
        scaleZ: 0.94,
        bodyTintHex: tint,
        bodyTintStrength: 0.85,
        visorHex: 0xd6a682,
        visorEmissiveIntensity: 0.04,
        accessory: 'none',
      };
    }
    case 'sniper':
      return {
        scaleX: 0.98,
        scaleY: 1.0,
        scaleZ: 0.98,
        bodyTintHex: 0x222933,
        bodyTintStrength: 0.82,
        visorHex: 0xef4444,
        visorEmissiveIntensity: 1.25,
        accessory: 'rifle',
      };
    case 'shotgunner':
    case 'pyro':
      return {
        scaleX: 1.08,
        scaleY: 1.04,
        scaleZ: 1.08,
        bodyTintHex: 0x6e3a2d,
        bodyTintStrength: 0.74,
        visorHex: 0xfb923c,
        visorEmissiveIntensity: 1.1,
        accessory: 'shotgun',
      };
    case 'nemesis_dale':
      return {
        scaleX: 1.05,
        scaleY: 1.03,
        scaleZ: 1.05,
        bodyTintHex: 0x7c6a43,
        bodyTintStrength: 0.72,
        visorHex: 0xfbbf24,
        visorEmissiveIntensity: 1.25,
      };
    case 'nemesis_mara':
      return {
        scaleX: 1.0,
        scaleY: 1.02,
        scaleZ: 1.0,
        bodyTintHex: 0x2a3d55,
        bodyTintStrength: 0.78,
        visorHex: 0x38bdf8,
        visorEmissiveIntensity: 1.3,
      };
    case 'guard':
    default:
      return {
        scaleX: 1.0,
        scaleY: 1.0,
        scaleZ: 1.0,
        bodyTintHex: 0x38495e,
        bodyTintStrength: 0.74,
        visorHex: 0xf59e0b,
        visorEmissiveIntensity: 1.05,
        accessory: 'rifle',
      };
  }
}
