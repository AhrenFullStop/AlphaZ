import * as THREE from 'three';
import type { WeaponId } from '../../types';
import { createToonGradientMap } from '../textures';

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
  setStrainTint?(colorHex: number | null): void;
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

export function getOutlineMaterial(thickness: number, colorHex: number): THREE.ShaderMaterial {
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

export function makeToonMat(
  color: number,
  extra?: Partial<THREE.MeshToonMaterialParameters>
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: createToonGradientMap(),
    ...extra,
  });
}

export function makeStdMat(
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

export function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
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

export function attachHighlightHelper(group: THREE.Group): (colorHex: number | null) => void {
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
