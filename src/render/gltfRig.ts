import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HumanArchetype, WeaponId, ZombieClass } from '../types';
import type { AnimatedRig, RigAnimState } from './models';

export type ModelKey = 'rogue_hooded' | 'rogue' | 'barbarian' | 'knight' | 'mage';

const MODEL_PATHS: Record<ModelKey, string> = {
  rogue_hooded: './models/Rogue_Hooded.glb',
  rogue: './models/Rogue.glb',
  barbarian: './models/Barbarian.glb',
  knight: './models/Knight.glb',
  mage: './models/Mage.glb',
};

const loader = new GLTFLoader();
const cache = new Map<ModelKey, Promise<GLTF | null>>();

export function loadModelTemplate(key: ModelKey): Promise<GLTF | null> {
  const existing = cache.get(key);
  if (existing) return existing;
  const p = loader
    .loadAsync(MODEL_PATHS[key])
    .then((gltf) => gltf)
    .catch((err) => {
      console.warn(`[gltfRig] Failed to load ${key}:`, err);
      return null;
    });
  cache.set(key, p);
  return p;
}

/** Kick off background preloading of all CC0 KayKit character rigs on startup. */
export function preloadCharacterModels(): void {
  (Object.keys(MODEL_PATHS) as ModelKey[]).forEach((k) => {
    void loadModelTemplate(k);
  });
}

export interface RigVisualSpec {
  model: ModelKey;
  scale: number;
  tintHex: number;
  tintStrength: number;
  emissiveHex?: number;
  emissiveIntensity?: number;
  eyeGlowHex?: number;
  isLegless?: boolean;
  isZombie?: boolean;
  hideWeaponsInModel?: boolean;
}

function pickClip(clips: THREE.AnimationClip[], names: string[]): THREE.AnimationClip | null {
  for (const name of names) {
    const found = clips.find((c) => c.name === name);
    if (found) return found;
  }
  return clips[0] ?? null;
}

function mapStateToClipNames(state: RigAnimState, speed: number, isZombie: boolean): string[] {
  switch (state) {
    case 'dead':
      return ['Death_A_Pose', 'Death_A', 'Death_B_Pose'];
    case 'infected':
      return ['Lie_Idle', 'Lie_Pose', 'Death_B_Pose'];
    case 'dive':
      return ['Dodge_Forward', 'Jump_Full_Long', 'Running_B'];
    case 'jump':
      return ['Jump_Idle', 'Jump_Full_Short', 'Jump_Start'];
    case 'climb':
      return ['Interact', 'Walking_A'];
    case 'attack':
      return isZombie
        ? ['Unarmed_Melee_Attack_Punch_A', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab']
        : ['1H_Ranged_Shoot', '1H_Melee_Attack_Stab'];
    case 'aim':
      return ['1H_Ranged_Aiming', '2H_Ranged_Aiming', 'Idle'];
    case 'sprint':
      return ['Running_A', 'Running_B', 'Walking_A'];
    case 'crouch':
      return speed > 0.25 ? ['Walking_C', 'Walking_B', 'Walking_A'] : ['Idle', 'Unarmed_Idle'];
    case 'warm_hands':
      return ['Interact', 'Cheer', 'Idle'];
    case 'injured':
      return ['Hit_A', 'Idle'];
    case 'move':
      if (speed > 4.8) return ['Running_A', 'Running_B', 'Walking_A'];
      return isZombie ? ['Walking_B', 'Walking_C', 'Walking_A'] : ['Walking_A', 'Walking_B'];
    case 'idle':
    default:
      return isZombie ? ['Unarmed_Idle', 'Idle'] : ['Idle', 'Unarmed_Idle'];
  }
}

/**
 * Wraps an existing procedural AnimatedRig so it renders immediately, then seamlessly
 * swaps in the real rigged & animated KayKit GLB skeleton once loaded.
 */
export function wrapWithRiggedGLB(fallback: AnimatedRig, spec: RigVisualSpec): AnimatedRig {
  const root = fallback.group;
  const fallbackChildren = [...root.children];

  let glbRoot: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let clips: THREE.AnimationClip[] = [];
  let activeAction: THREE.AnimationAction | null = null;
  let activeClipName = '';
  let currentHighlight: number | null = null;
  let currentWeapon: WeaponId = 'none';

  const tintedMats: { mat: THREE.MeshStandardMaterial; baseEmissive: THREE.Color; baseEmissiveInt: number }[] = [];
  let weaponAttachment: THREE.Group | null = null;
  let infectedGlowRing: THREE.Mesh | null = null;

  void loadModelTemplate(spec.model).then((gltf) => {
    if (!gltf) return;

    const clone = SkeletonUtils.clone(gltf.scene);
    clone.scale.setScalar(spec.scale);
    clone.position.set(0, spec.isLegless ? -0.58 * spec.scale : 0, 0);

    const tintColor = new THREE.Color(spec.tintHex);

    clone.traverse((obj) => {
      const lowerName = (obj.name || '').toLowerCase();

      // Hide default medieval weapons/shields/quivers on the KayKit character so it fits modern apocalypse
      if (
        spec.hideWeaponsInModel !== false &&
        (lowerName.includes('sword') ||
          lowerName.includes('dagger') ||
          lowerName.includes('knife') ||
          lowerName.includes('axe') ||
          lowerName.includes('shield') ||
          lowerName.includes('bow') ||
          lowerName.includes('crossbow') ||
          lowerName.includes('quiver') ||
          lowerName.includes('staff') ||
          lowerName.includes('spellbook') ||
          lowerName.includes('mug'))
      ) {
        obj.visible = false;
        return;
      }

      // Legless Crawler: hide lower leg meshes completely
      if (
        spec.isLegless &&
        (lowerName.includes('legleft') ||
          lowerName.includes('legright') ||
          lowerName.includes('foot') ||
          lowerName.includes('shin'))
      ) {
        obj.visible = false;
        return;
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const newMats = srcMats.map((m) => {
          const cloned = m.clone() as THREE.MeshStandardMaterial;
          if (cloned.color) {
            cloned.color.lerp(tintColor, spec.tintStrength);
          }
          if (spec.emissiveHex !== undefined && cloned.emissive) {
            cloned.emissive.setHex(spec.emissiveHex);
            cloned.emissiveIntensity = spec.emissiveIntensity ?? 0.14;
          }
          if (cloned.roughness !== undefined) {
            cloned.roughness = Math.max(0.45, Math.min(0.82, cloned.roughness));
          }
          tintedMats.push({
            mat: cloned,
            baseEmissive: cloned.emissive ? cloned.emissive.clone() : new THREE.Color(0),
            baseEmissiveInt: cloned.emissiveIntensity ?? 0,
          });
          return cloned;
        });
        mesh.material = Array.isArray(mesh.material) ? newMats : newMats[0];
      }
    });

    // Glowing eyes for Alpha Z / Zombies
    if (spec.eyeGlowHex !== undefined) {
      const eyeGroup = new THREE.Group();
      const eyeMat = new THREE.MeshBasicMaterial({ color: spec.eyeGlowHex });
      const eyeGeo = new THREE.SphereGeometry(0.036, 8, 8);
      const lEye = new THREE.Mesh(eyeGeo, eyeMat);
      const rEye = new THREE.Mesh(eyeGeo, eyeMat);
      lEye.position.set(-0.085, 1.54 * spec.scale, 0.22 * spec.scale);
      rEye.position.set(0.085, 1.54 * spec.scale, 0.22 * spec.scale);
      eyeGroup.add(lEye, rEye);
      clone.add(eyeGroup);
    }

    // Modern weapon attachment group (pistol / shotgun) for Cole or guards
    weaponAttachment = new THREE.Group();
    weaponAttachment.position.set(0.32 * spec.scale, 1.05 * spec.scale, 0.34 * spec.scale);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 });
    const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.34), barrelMat);
    pistol.name = 'az_pistol';
    pistol.visible = false;
    const shotgun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.62), barrelMat);
    shotgun.name = 'az_shotgun';
    shotgun.visible = false;
    weaponAttachment.add(pistol, shotgun);
    clone.add(weaponAttachment);

    // Bio-infection ground pulse ring (visible when downed & infected)
    const ringGeo = new THREE.RingGeometry(0.42, 0.58, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    infectedGlowRing = new THREE.Mesh(ringGeo, ringMat);
    infectedGlowRing.position.y = 0.06;
    infectedGlowRing.visible = false;
    root.add(infectedGlowRing);

    // Hide procedural fallback body meshes, but keep floating health bars & flashlight origin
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

    root.add(clone);
    glbRoot = clone;
    mixer = new THREE.AnimationMixer(clone);
    clips = gltf.animations;

    const idleClip = pickClip(clips, mapStateToClipNames('idle', 0, Boolean(spec.isZombie)));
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
    for (const entry of tintedMats) {
      if (colorHex !== null) {
        entry.mat.emissive.setHex(colorHex);
        entry.mat.emissiveIntensity = 0.55;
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

  return {
    group: root,
    flashlightOrigin: fallback.flashlightOrigin,
    update(dt: number, speed: number, state: RigAnimState, time: number): void {
      if (!glbRoot || !mixer) {
        fallback.update(dt, speed, state, time);
        return;
      }

      const desiredNames = mapStateToClipNames(state, speed, Boolean(spec.isZombie));
      const clip = pickClip(clips, desiredNames);
      if (clip && clip.name !== activeClipName) {
        const nextAction = mixer.clipAction(clip);
        nextAction.reset();
        if (state === 'dead' || state === 'dive' || state === 'attack') {
          nextAction.setLoop(THREE.LoopOnce, 1);
          nextAction.clampWhenFinished = true;
        } else {
          nextAction.setLoop(THREE.LoopRepeat, Infinity);
        }
        nextAction.play();
        if (activeAction) {
          activeAction.crossFadeTo(nextAction, 0.14, true);
        }
        activeAction = nextAction;
        activeClipName = clip.name;
      }

      // Scale playback speed smoothly for movement
      if (activeAction) {
        if (state === 'sprint') activeAction.timeScale = 1.25;
        else if (state === 'crouch') activeAction.timeScale = speed > 0.2 ? 0.95 : 0.7;
        else if (state === 'move') activeAction.timeScale = Math.max(0.7, Math.min(1.4, speed / 3.6));
        else if (state === 'attack') activeAction.timeScale = 1.45;
        else activeAction.timeScale = 1.0;
      }

      mixer.update(dt);

      // Visual posture accents (crouch squat, crawler ground drag, infected pulse)
      const baseY = spec.isLegless ? -0.56 * spec.scale : 0;
      const targetY =
        state === 'crouch'
          ? baseY - 0.24
          : state === 'dive'
            ? baseY - 0.34
            : state === 'infected'
              ? baseY + 0.02
              : baseY;
      glbRoot.position.y += (targetY - glbRoot.position.y) * Math.min(1, dt * 12);

      const targetPitch =
        spec.isLegless
          ? 0.85
          : state === 'crouch'
            ? 0.24
            : state === 'dive'
              ? 0.65
              : 0;
      glbRoot.rotation.x += (targetPitch - glbRoot.rotation.x) * Math.min(1, dt * 12);

      if (infectedGlowRing) {
        infectedGlowRing.visible = state === 'infected';
        if (state === 'infected') {
          const s = 0.92 + Math.sin(time * 5.0) * 0.12;
          infectedGlowRing.scale.setScalar(s);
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
    model: 'rogue_hooded',
    scale: 0.9,
    tintHex: 0x4d6b47,
    tintStrength: 0.55,
    eyeGlowHex: 0x34d399,
    isZombie: false,
  };
}

export function getZombieRigSpec(zClass: ZombieClass): RigVisualSpec {
  if (zClass === 'brute') {
    return {
      model: 'barbarian',
      scale: 1.16,
      tintHex: 0x4d7c59,
      tintStrength: 0.68,
      emissiveHex: 0x14532d,
      emissiveIntensity: 0.16,
      eyeGlowHex: 0xf59e0b,
      isZombie: true,
    };
  }
  if (zClass === 'crawler') {
    return {
      model: 'rogue',
      scale: 0.82,
      tintHex: 0x3b7a6c,
      tintStrength: 0.7,
      emissiveHex: 0x0f766e,
      emissiveIntensity: 0.14,
      eyeGlowHex: 0x38bdf8,
      isLegless: true,
      isZombie: true,
    };
  }
  return {
    model: 'rogue',
    scale: 0.85,
    tintHex: 0x5c8a62,
    tintStrength: 0.65,
    emissiveHex: 0x166534,
    emissiveIntensity: 0.12,
    eyeGlowHex: 0x4ade80,
    isZombie: true,
  };
}

export function getHumanRigSpec(archetype: HumanArchetype): RigVisualSpec {
  switch (archetype) {
    case 'civilian':
      return {
        model: 'rogue',
        scale: 0.84,
        tintHex: 0xc28e5c,
        tintStrength: 0.42,
      };
    case 'sniper':
      return {
        model: 'rogue_hooded',
        scale: 0.88,
        tintHex: 0x334155,
        tintStrength: 0.58,
      };
    case 'shotgunner':
    case 'pyro':
      return {
        model: 'knight',
        scale: 0.94,
        tintHex: 0x7c2d12,
        tintStrength: 0.5,
      };
    case 'nemesis_dale':
      return {
        model: 'knight',
        scale: 0.96,
        tintHex: 0xb45309,
        tintStrength: 0.55,
        emissiveHex: 0x78350f,
        emissiveIntensity: 0.14,
      };
    case 'nemesis_mara':
      return {
        model: 'rogue_hooded',
        scale: 0.95,
        tintHex: 0x1e293b,
        tintStrength: 0.62,
        emissiveHex: 0x1d4ed8,
        emissiveIntensity: 0.14,
      };
    case 'guard':
    default:
      return {
        model: 'knight',
        scale: 0.88,
        tintHex: 0x3b526b,
        tintStrength: 0.5,
      };
  }
}
