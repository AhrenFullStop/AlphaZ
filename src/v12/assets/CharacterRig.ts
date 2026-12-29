import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AssetLoader, LookId } from './AssetLoader';

const ONCE_CLIPS = new Set([
  'die_back',
  'die_front',
  'z_die',
  'z_die2',
  'z_attack',
  'crawl_bite',
  'g_shoot',
  'g_butt',
  'r_left',
  'r_right',
  'r_gut',
  'r_back',
  'getup',
  'call',
  'swing',
]);

const NAT_SPEED: Record<string, number> = {
  walk: 1.0,
  run: 2.8,
  sneak: 0.8,
  g_walk: 1.0,
  g_run: 2.8,
  z_walk1: 0.72,
  z_walk2: 0.82,
  z_walk3: 1.08,
  z_run: 2.9,
  crawl: 0.77,
};

function createInkOutlineMaterial(colorHex: number, thickness: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uThick: { value: thickness },
      uAlpha: { value: 1.0 },
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform float uThick;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        transformed += normalize(objectNormal) * uThick;
        #include <skinning_vertex>
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uAlpha;
      void main() {
        gl_FragColor = vec4(uColor, uAlpha);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
    transparent: false,
  });
}

function createPulseHighlightMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uAlpha: { value: 0.0 },
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        transformed += normalize(objectNormal) * 0.025;
        #include <skinning_vertex>
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uAlpha;
      void main() {
        if (uAlpha <= 0.01) discard;
        gl_FragColor = vec4(uColor, uAlpha);
      }
    `,
    side: THREE.FrontSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
  });
}

export class CharacterRig {
  public readonly root: THREE.Group;
  public readonly body: THREE.Object3D;
  public readonly look: LookId;
  public readonly scale: number;
  public readonly mixer: THREE.AnimationMixer;
  public readonly bones: Record<string, THREE.Object3D> = {};

  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly outlineMeshes: THREE.SkinnedMesh[] = [];
  private readonly pulseMeshes: THREE.SkinnedMesh[] = [];
  private readonly pulseMat: THREE.ShaderMaterial;
  private readonly inkMat: THREE.ShaderMaterial;
  private readonly eyeGroup: THREE.Group | null = null;

  private weaponObj: THREE.Object3D | null = null;
  private curClip = '';
  private yawCurrent = 0;
  private headTmp = new THREE.Vector3();
  private alive = true;
  private pulseAlpha = 0;

  constructor(
    assets: AssetLoader,
    look: LookId,
    options: { showInk?: boolean; eyeColor?: number; scaleMult?: number } = {}
  ) {
    this.look = look;
    const tpl = assets.getCharSync(look);
    if (!tpl) {
      throw new Error(`Character look not preloaded: ${look}`);
    }
    this.scale = tpl.spec.scale * (options.scaleMult ?? 1);
    this.root = new THREE.Group();
    this.root.name = `char_${look}`;
    this.root.scale.setScalar(this.scale);

    // Must use SkeletonUtils.clone for skinned characters
    this.body = cloneSkinned(tpl.scene);
    this.root.add(this.body);

    this.inkMat = createInkOutlineMaterial(0x070809, tpl.spec.infected ? 0.0085 : 0.0095);
    this.pulseMat = createPulseHighlightMaterial(tpl.spec.infected ? 0x8dbbdc : 0xe2762b);

    const skinnedMeshes: THREE.SkinnedMesh[] = [];
    this.body.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        // Skip LOD1 if LOD0 exists so we render sharp near silhouettes
        if (sm.name.startsWith('LOD1') || sm.parent?.name.startsWith('LOD1')) {
          sm.visible = false;
          return;
        }
        sm.material = tpl.material;
        sm.castShadow = true;
        sm.receiveShadow = true;
        sm.frustumCulled = false;
        skinnedMeshes.push(sm);
      }
    });

    // Build restrained dark ink hull + acoustic pulse overlay sharing exact skeletons
    for (const sm of skinnedMeshes) {
      if (options.showInk !== false) {
        const outline = new THREE.SkinnedMesh(sm.geometry, this.inkMat);
        outline.bind(sm.skeleton, sm.bindMatrix);
        outline.frustumCulled = false;
        outline.castShadow = false;
        outline.receiveShadow = false;
        sm.parent?.add(outline);
        this.outlineMeshes.push(outline);
      }

      const pulse = new THREE.SkinnedMesh(sm.geometry, this.pulseMat);
      pulse.bind(sm.skeleton, sm.bindMatrix);
      pulse.frustumCulled = false;
      pulse.castShadow = false;
      pulse.receiveShadow = false;
      pulse.renderOrder = 20;
      pulse.visible = false;
      sm.parent?.add(pulse);
      this.pulseMeshes.push(pulse);
    }

    // Cache Rocketbox Bip01 bones
    const wantedBones = ['Head', 'R Hand', 'L Hand', 'Spine2', 'Spine1', 'Pelvis', 'Neck'];
    this.body.traverse((obj) => {
      for (const b of wantedBones) {
        if (obj.name === `Bip01 ${b}` || obj.name === `Bip01_${b.replace(' ', '_')}`) {
          this.bones[b] = obj;
        }
      }
    });

    // Subtle infected eye embers on zombie companions
    if (tpl.spec.infected && this.bones.Head) {
      const eyeMat = new THREE.MeshBasicMaterial({
        color: options.eyeColor ?? 0xff6e24,
      });
      const eyeGeo = new THREE.SphereGeometry(0.014, 6, 6);
      const eyes = new THREE.Group();
      const left = new THREE.Mesh(eyeGeo, eyeMat);
      const right = new THREE.Mesh(eyeGeo, eyeMat);
      const zOff = tpl.spec.fem ? 0.098 : 0.115;
      const yOff = 0.055;
      left.position.set(0.032, yOff, zOff);
      right.position.set(-0.032, yOff, zOff);
      eyes.add(left, right);
      this.bones.Head.add(eyes);
      this.eyeGroup = eyes;
    }

    this.mixer = new THREE.AnimationMixer(this.body);

    // Pre-bind all shared animation clips found in AssetLoader
    for (const [name, clip] of assets.getAllClips()) {
      const action = this.mixer.clipAction(clip);
      if (ONCE_CLIPS.has(name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions.set(name, action);
    }

    // Start in clean idle pose immediately
    const idleClip = tpl.spec.infected ? 'z_idle' : 'g_idle';
    if (this.actions.has(idleClip)) {
      this.play(idleClip, 0);
      this.mixer.update(0.01);
    }
  }

  public get currentClip(): string {
    return this.curClip;
  }

  public hasClip(name: string): boolean {
    return this.actions.has(name);
  }

  public play(clipName: string, fadeSec = 0.2, speed = 1.0): void {
    const target = this.actions.get(clipName) ?? this.actions.get('g_idle') ?? this.actions.get('z_idle');
    if (!target) return;
    if (this.curClip === clipName) {
      target.setEffectiveTimeScale(speed);
      return;
    }
    const prev = this.curClip ? this.actions.get(this.curClip) : undefined;
    target.enabled = true;
    target.reset();
    target.setEffectiveWeight(1);
    target.setEffectiveTimeScale(speed);
    target.play();
    if (prev && prev !== target && fadeSec > 0) {
      target.crossFadeFrom(prev, fadeSec, false);
    } else if (prev && prev !== target) {
      prev.stop();
    }
    this.curClip = clipName;
  }

  public restart(clipName: string, fadeSec = 0.08, speed = 1.0): void {
    const target = this.actions.get(clipName);
    if (!target) return;
    const isDeath = clipName === 'die_back' || clipName === 'die_front' || clipName === 'z_die' || clipName === 'z_die2';
    if (isDeath) {
      this.mixer.stopAllAction();
      target.enabled = true;
      target.reset();
      target.setEffectiveWeight(1);
      target.setEffectiveTimeScale(speed);
      target.play();
      this.mixer.update(0.06);
      this.curClip = clipName;
      return;
    }
    const prev = this.curClip ? this.actions.get(this.curClip) : undefined;
    target.enabled = true;
    target.reset();
    target.setEffectiveWeight(1);
    target.setEffectiveTimeScale(speed);
    target.play();
    if (prev && prev !== target && fadeSec > 0) {
      target.crossFadeFrom(prev, fadeSec, false);
    } else if (prev && prev !== target) {
      prev.stop();
    }
    this.curClip = clipName;
  }

  public loco(clipName: string, moveSpeed: number): void {
    const nat = NAT_SPEED[clipName];
    const speed = nat ? Math.max(0.45, Math.min(2.2, moveSpeed / (nat * this.scale))) : 1;
    this.play(clipName, 0.22, speed);
  }

  public attachWeapon(mesh: THREE.Object3D, kind: 'rifle' | 'pistol'): void {
    if (this.weaponObj && this.weaponObj.parent) {
      this.weaponObj.parent.remove(this.weaponObj);
    }
    const hand = this.bones['R Hand'];
    if (!hand) return;
    this.weaponObj = mesh;
    hand.add(mesh);
    if (kind === 'pistol') {
      mesh.position.set(0.03, 0.02, 0.05);
      mesh.rotation.set(0, -Math.PI / 2, 0);
      mesh.scale.setScalar(0.95);
    } else {
      mesh.position.set(0.02, 0.04, 0.14);
      mesh.rotation.set(0, -Math.PI / 2, 0);
      mesh.scale.setScalar(0.98);
    }
  }

  public dropWeapon(): void {
    if (this.weaponObj) {
      this.weaponObj.visible = false;
    }
  }

  public attachPropToSpine(mesh: THREE.Object3D, pos: [number, number, number], rot: [number, number, number], scale: number): void {
    const spine = this.bones.Spine2;
    if (!spine) return;
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.scale.setScalar(scale);
    spine.add(mesh);
  }

  public setPulseHighlight(alpha: number, isHostile: boolean): void {
    this.pulseAlpha = Math.max(0, Math.min(1, alpha));
    this.pulseMat.uniforms.uColor.value.setHex(isHostile ? 0xe2762b : 0x8dbbdc);
    this.pulseMat.uniforms.uAlpha.value = this.pulseAlpha * 0.58;
    const vis = this.pulseAlpha > 0.02;
    for (const pm of this.pulseMeshes) {
      pm.visible = vis;
    }
  }

  public setAlive(alive: boolean): void {
    this.alive = alive;
    if (!alive && this.eyeGroup) {
      this.eyeGroup.visible = false;
    }
    if (!alive) {
      this.dropWeapon();
      for (const om of this.outlineMeshes) {
        om.visible = false;
      }
      this.setPulseHighlight(0, false);
    }
  }

  public setTransform(x: number, y: number, z: number, yawRad: number, dt: number, snap = false): void {
    this.root.position.set(x, y, z);
    if (snap) {
      this.yawCurrent = yawRad;
    } else {
      let diff = yawRad - this.yawCurrent;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yawCurrent += diff * (1 - Math.exp(-10 * dt));
    }
    this.root.rotation.y = this.yawCurrent;
  }

  public getHeadWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    const head = this.bones.Head;
    if (head) {
      head.getWorldPosition(this.headTmp);
      return out.copy(this.headTmp).add(new THREE.Vector3(0, 0.1, 0));
    }
    return out.set(this.root.position.x, this.root.position.y + 1.56 * this.scale, this.root.position.z);
  }

  public update(dt: number): void {
    if (!this.alive && this.curClip && ONCE_CLIPS.has(this.curClip)) {
      this.mixer.update(Math.min(dt, 0.05));
      return;
    }
    this.mixer.update(Math.min(dt, 0.08));
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.inkMat.dispose();
    this.pulseMat.dispose();
  }
}
