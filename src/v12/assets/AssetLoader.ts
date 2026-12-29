import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export type LookId =
  | 'guard'
  | 'heavy'
  | 'burn'
  | 'zbrute'
  | 'zsoldier'
  | 'zmedic'
  | 'znurse'
  | 'zciv';

export type SurfaceId =
  | 'asphalt_04'
  | 'brown_mud_leaves_01'
  | 'concrete_floor_worn_001'
  | 'concrete_wall_004'
  | 'concrete_wall_007'
  | 'corrugated_iron_03'
  | 'damaged_plaster'
  | 'green_metal_rust'
  | 'rusty_metal_02'
  | 'painted_concrete';

export type SkyMood = 'dawn' | 'night';

interface LookSpec {
  model: string;
  tex: string;
  hair?: boolean;
  scale: number;
  infected: boolean;
  fem?: boolean;
}

export const LOOK_SPECS: Record<LookId, LookSpec> = {
  guard: { model: 'Military_Male_01', tex: 'guard', scale: 1.0, infected: false },
  heavy: { model: 'Heavy', tex: 'heavy', scale: 1.07, infected: false },
  burn: { model: 'J_burn', tex: 'J_burn', scale: 1.03, infected: false },
  zbrute: { model: 'Fire_Male_03', tex: 'zbrute', scale: 1.18, infected: true },
  zsoldier: { model: 'Military_Male_06', tex: 'zsoldier1', scale: 1.0, infected: true },
  zmedic: { model: 'Medical_Male_01', tex: 'zmedic1', hair: true, scale: 0.96, infected: true },
  znurse: { model: 'Medical_Female_01', tex: 'znurse1', hair: true, scale: 0.98, infected: true, fem: true },
  zciv: { model: 'Male_Adult_05', tex: 'zcivA1', hair: true, scale: 1.0, infected: true },
};

export const CORE_PROPS = [
  'service_pistol',
  'bolt_action_rifle_7_62',
  'hatchet',
  'machete',
  'concrete_road_barrier_02',
  'covered_car',
  'Barrel_01',
  'Barrel_02',
  'barrel_03',
  'propane_tank',
  'portable_generator',
  'portable_searchlight',
  'power_box_01',
  'security_camera_01',
  'ammo_box',
  'wooden_crate_01',
  'wooden_crate_02',
  'wooden_military_crate',
  'old_military_crate',
  'metal_jerrycan_green',
  'stone_fire_pit',
  'rock_07',
  'rock_09',
  'dead_tree_trunk',
  'shrub_03',
  'industrial_wall_lamp',
  'vintage_radio_transceiver',
  'metal_office_desk',
  'classic_laptop',
  'medical_box',
  'trashbag',
  'utility_box_01',
] as const;

export type PropId = (typeof CORE_PROPS)[number];

export const CORE_SURFACES: SurfaceId[] = [
  'asphalt_04',
  'brown_mud_leaves_01',
  'concrete_floor_worn_001',
  'concrete_wall_004',
  'concrete_wall_007',
  'corrugated_iron_03',
  'damaged_plaster',
  'green_metal_rust',
  'rusty_metal_02',
  'painted_concrete',
];

const SURFACE_TINTS: Partial<Record<SurfaceId, number>> = {
  brown_mud_leaves_01: 0x62808d,
  asphalt_04: 0x8e8e92,
  damaged_plaster: 0xbabdb4,
  green_metal_rust: 0x997982,
};

export interface CharacterTemplate {
  scene: THREE.Group;
  material: THREE.MeshStandardMaterial;
  spec: LookSpec;
}

export interface SkyEnvResult {
  envMap: THREE.Texture;
  dome: THREE.Mesh;
}

const BASE = import.meta.env.BASE_URL;

export function ensureUv1(geom: THREE.BufferGeometry): void {
  const uv = geom.getAttribute('uv');
  if (uv && !geom.getAttribute('uv1')) {
    geom.setAttribute('uv1', uv);
  }
}

export class AssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly ktx2Loader: KTX2Loader;
  private readonly rgbeLoader: RGBELoader;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly maxAniso: number;

  private readonly texCache = new Map<string, Promise<THREE.CompressedTexture>>();
  private readonly matCache = new Map<string, Promise<THREE.MeshStandardMaterial>>();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private readonly propCache = new Map<string, Promise<{ scene: THREE.Group; mat: THREE.MeshStandardMaterial }>>();
  private readonly charCache = new Map<LookId, Promise<CharacterTemplate>>();
  private readonly skyCache = new Map<SkyMood, Promise<SkyEnvResult>>();
  private animClips = new Map<string, THREE.AnimationClip>();
  private animPromise: Promise<Map<string, THREE.AnimationClip>> | null = null;
  private skyDomeGeo: THREE.SphereGeometry | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);
    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath(`${BASE}basis/`);
    this.ktx2Loader.detectSupport(renderer);

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);

    this.rgbeLoader = new RGBELoader();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  public getClip(name: string): THREE.AnimationClip | undefined {
    return this.animClips.get(name);
  }

  public getAllClips(): Map<string, THREE.AnimationClip> {
    return this.animClips;
  }

  public loadKtx2(name: string, isSrgb: boolean): Promise<THREE.CompressedTexture> {
    const key = `${name}:${isSrgb ? 's' : 'l'}`;
    let p = this.texCache.get(key);
    if (!p) {
      p = new Promise<THREE.CompressedTexture>((resolve, reject) => {
        this.ktx2Loader.load(
          `${BASE}a/t/${name}.ktx2`,
          (tex) => {
            tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.anisotropy = this.maxAniso;
            tex.flipY = false;
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          (err) => reject(new Error(`KTX2 failed ${name}: ${String(err)}`))
        );
      });
      this.texCache.set(key, p);
    }
    return p;
  }

  public loadGltf(name: string): Promise<GLTF> {
    let p = this.gltfCache.get(name);
    if (!p) {
      p = new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(
          `${BASE}a/m/${name}.glb`,
          (gltf) => resolve(gltf),
          undefined,
          (err) => reject(new Error(`GLB failed ${name}: ${String(err)}`))
        );
      });
      this.gltfCache.set(name, p);
    }
    return p;
  }

  public loadPbrMaterial(
    key: string,
    cName: string,
    nName: string,
    oName: string,
    customizer?: (m: THREE.MeshStandardMaterial) => void
  ): Promise<THREE.MeshStandardMaterial> {
    let p = this.matCache.get(key);
    if (!p) {
      p = Promise.all([
        this.loadKtx2(cName, true),
        this.loadKtx2(nName, false),
        this.loadKtx2(oName, false),
      ]).then(([map, normalMap, ormMap]) => {
        const mat = new THREE.MeshStandardMaterial({
          name: key,
          map,
          normalMap,
          roughnessMap: ormMap,
          metalnessMap: ormMap,
          aoMap: ormMap,
          aoMapIntensity: 0.72,
          roughness: 1.0,
          metalness: 1.0,
        });
        customizer?.(mat);
        mat.needsUpdate = true;
        return mat;
      });
      this.matCache.set(key, p);
    }
    return p;
  }

  public loadSurface(name: SurfaceId): Promise<THREE.MeshStandardMaterial> {
    return this.loadPbrMaterial(
      `s_${name}`,
      `s_${name}_c`,
      `s_${name}_n`,
      `s_${name}_o`,
      (m) => {
        const tint = SURFACE_TINTS[name];
        if (tint !== undefined) m.color.setHex(tint);
        if (name === 'corrugated_iron_03' || name === 'green_metal_rust' || name === 'rusty_metal_02') {
          m.side = THREE.DoubleSide;
        }
      }
    );
  }

  public loadProp(name: string): Promise<{ scene: THREE.Group; mat: THREE.MeshStandardMaterial }> {
    let p = this.propCache.get(name);
    if (!p) {
      p = Promise.all([
        this.loadGltf(name),
        this.loadPbrMaterial(`p_${name}`, `p_${name}_c`, `p_${name}_n`, `p_${name}_o`, (m) => {
          if (name === 'shrub_03') {
            m.side = THREE.DoubleSide;
            m.alphaTest = 0.35;
          }
          if (name === 'bolt_action_rifle_7_62') {
            m.color.setRGB(0.26, 0.29, 0.31);
            m.metalnessMap = null;
            m.metalness = 0.35;
            m.roughness = 0.55;
          }
          if (name === 'service_pistol') {
            m.metalness = 0.85;
            m.roughness = 0.75;
          }
        }),
      ]).then(([gltf, mat]) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            ensureUv1(mesh.geometry);
            mesh.material = mat;
          }
        });
        return { scene: root, mat };
      });
      this.propCache.set(name, p);
    }
    return p;
  }

  public async instantiateProp(
    name: string,
    opts: { scale?: number; castShadow?: boolean; receiveShadow?: boolean } = {}
  ): Promise<THREE.Group> {
    const { scene, mat } = await this.loadProp(name);
    const clone = scene.clone(true);
    const cast = opts.castShadow ?? !/shrub_03|ammo_box|trashbag|classic_laptop|metal_jerrycan/.test(name);
    const receive = opts.receiveShadow ?? true;
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.material = mat;
        mesh.castShadow = cast;
        mesh.receiveShadow = receive;
      }
    });
    if (opts.scale !== undefined) clone.scale.setScalar(opts.scale);
    return clone;
  }

  public loadPropSync(name: string): { scene: THREE.Group; mat: THREE.MeshStandardMaterial } | null {
    // Synchronous clone helper populated after preloadAll completes
    return this.readyProps.get(name) ?? null;
  }

  private readonly readyProps = new Map<string, { scene: THREE.Group; mat: THREE.MeshStandardMaterial }>();
  private readonly readySurfs = new Map<SurfaceId, THREE.MeshStandardMaterial>();
  private readonly readyChars = new Map<LookId, CharacterTemplate>();

  public getSurfaceSync(name: SurfaceId): THREE.MeshStandardMaterial | null {
    return this.readySurfs.get(name) ?? null;
  }

  public getCharSync(look: LookId): CharacterTemplate | null {
    return this.readyChars.get(look) ?? null;
  }

  public clonePropSync(
    name: string,
    opts: { scale?: number; castShadow?: boolean; receiveShadow?: boolean } = {}
  ): THREE.Group {
    const entry = this.readyProps.get(name);
    if (!entry) {
      const g = new THREE.Group();
      g.name = `missing_${name}`;
      return g;
    }
    const clone = entry.scene.clone(true);
    const cast = opts.castShadow ?? !/shrub_03|ammo_box|trashbag|classic_laptop|metal_jerrycan/.test(name);
    const receive = opts.receiveShadow ?? true;
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.material = entry.mat;
        m.castShadow = cast;
        m.receiveShadow = receive;
      }
    });
    if (opts.scale !== undefined) clone.scale.setScalar(opts.scale);
    return clone;
  }

  public loadCharacterLook(look: LookId): Promise<CharacterTemplate> {
    let p = this.charCache.get(look);
    if (!p) {
      const spec = LOOK_SPECS[look];
      p = Promise.all([
        this.loadGltf(spec.model),
        this.loadPbrMaterial(
          `ch_${look}`,
          `ch_${spec.tex}_c`,
          `ch_${spec.tex}_n`,
          `ch_${spec.tex}_o`,
          (m) => {
            if (spec.hair) {
              m.alphaTest = 0.42;
              m.side = THREE.DoubleSide;
            }
            m.normalScale.set(1.0, 1.0);
            m.aoMapIntensity = 0.55;
            if (spec.infected) {
              m.color.setRGB(0.95, 0.94, 0.9);
            }
          }
        ),
      ]).then(([gltf, material]) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            ensureUv1((obj as THREE.Mesh).geometry);
          }
        });
        const tpl: CharacterTemplate = { scene: root, material, spec };
        this.readyChars.set(look, tpl);
        return tpl;
      });
      this.charCache.set(look, p);
    }
    return p;
  }

  public loadSharedAnims(): Promise<Map<string, THREE.AnimationClip>> {
    if (this.animPromise) return this.animPromise;
    this.animPromise = Promise.all([
      this.loadGltf('anims'),
      this.loadGltf('crawl'),
      this.loadGltf('moves'),
    ]).then((gltfs) => {
      const map = new Map<string, THREE.AnimationClip>();
      for (const gltf of gltfs) {
        for (const clip of gltf.animations) {
          const cleanName = (clip.name || '').replace(/\.\d+$/, '');
          if (cleanName) {
            map.set(cleanName, clip);
          }
        }
      }
      this.animClips = map;
      return map;
    });
    return this.animPromise;
  }

  public loadSkyEnv(mood: SkyMood): Promise<SkyEnvResult> {
    let p = this.skyCache.get(mood);
    if (!p) {
      p = new Promise<SkyEnvResult>((resolve, reject) => {
        this.rgbeLoader.load(
          `${BASE}a/sky/${mood}.hdr`,
          (hdr) => {
            hdr.mapping = THREE.EquirectangularReflectionMapping;
            const envMap = this.pmrem.fromEquirectangular(hdr).texture;
            hdr.dispose();
            const dome = this.buildSkyDome(mood);
            resolve({ envMap, dome });
          },
          undefined,
          (err) => reject(new Error(`HDR sky failed ${mood}: ${String(err)}`))
        );
      });
      this.skyCache.set(mood, p);
    }
    return p;
  }

  private buildSkyDome(mood: SkyMood): THREE.Mesh {
    if (!this.skyDomeGeo) {
      this.skyDomeGeo = new THREE.SphereGeometry(240, 32, 16);
    }
    const W = 1024;
    const H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const pal =
      mood === 'dawn'
        ? {
            top: '#324d6c',
            mid: '#6e7e92',
            low: '#d8b48e',
            ground: '#2c302c',
            cloud: '#566076',
            rim: '#f5cfa0',
            sun: '#fff0d0',
            stars: 0,
            clouds: 22,
          }
        : {
            top: '#060a14',
            mid: '#101a2e',
            low: '#263650',
            ground: '#0a0d12',
            cloud: '#0b1220',
            rim: '#3f5378',
            sun: '#b8caf0',
            stars: 280,
            clouds: 16,
          };

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, pal.top);
    grad.addColorStop(0.32, pal.mid);
    grad.addColorStop(0.49, pal.low);
    grad.addColorStop(0.54, pal.ground);
    grad.addColorStop(1.0, pal.ground);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    let s = mood === 'dawn' ? 17 : 43;
    const r = (a = 0, b = 1) => a + (b - a) * ((s = (s * 16807) % 2147483647) / 2147483647);

    for (let i = 0; i < pal.stars; i++) {
      ctx.fillStyle = `rgba(220,234,255,${r(0.25, 0.9)})`;
      const y = r(0, H * 0.42);
      const sz = r(0.7, 1.8);
      ctx.fillRect(r(0, W), y, sz, sz);
    }

    // Soft sun / moon halo on northern horizon facing down Haven Road
    const sx = W * 0.72;
    const sy = H * 0.40;
    for (const [rad, alpha] of [
      [180, 0.25],
      [85, 0.36],
      [26, 0.65],
    ] as const) {
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      rg.addColorStop(0, `${pal.sun}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`);
      rg.addColorStop(1, `${pal.sun}00`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sx, sy, 9, 0, Math.PI * 2);
    ctx.fill();

    // Soft horizontal cloud wisps near horizon (avoids equirectangular polar warping)
    const cloudGrad = ctx.createLinearGradient(0, H * 0.24, 0, H * 0.50);
    cloudGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
    cloudGrad.addColorStop(0.55, mood === 'dawn' ? 'rgba(96,104,122,0.34)' : 'rgba(18,28,48,0.42)');
    cloudGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = cloudGrad;
    ctx.fillRect(0, H * 0.24, W, H * 0.26);

    for (let i = 0; i < pal.clouds; i++) {
      const cx = r(0, W);
      const cy = r(H * 0.30, H * 0.465);
      const w = r(70, 210);
      const h = r(3, 9);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w);
      const tint = mood === 'dawn' ? (i % 3 === 0 ? 'rgba(244,198,154,' : 'rgba(72,82,102,') : 'rgba(28,42,68,';
      const alpha = r(0.14, 0.30);
      g.addColorStop(0.0, `${tint}${alpha.toFixed(2)})`);
      g.addColorStop(0.65, `${tint}${(alpha * 0.45).toFixed(2)})`);
      g.addColorStop(1.0, `${tint}0)`);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, h / w);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, w, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(this.skyDomeGeo, mat);
    dome.name = `skydome_${mood}`;
    dome.renderOrder = -10;
    return dome;
  }

  public async preloadAll(onProgress?: (pct: number, label: string) => void): Promise<void> {
    const tasks: Array<{ label: string; run: () => Promise<unknown> }> = [
      { label: 'Animations', run: () => this.loadSharedAnims() },
      { label: 'Dawn sky', run: () => this.loadSkyEnv('dawn') },
      { label: 'Night sky', run: () => this.loadSkyEnv('night') },
    ];

    for (const s of CORE_SURFACES) {
      tasks.push({
        label: s,
        run: async () => {
          const mat = await this.loadSurface(s);
          this.readySurfs.set(s, mat);
        },
      });
    }

    const lookKeys = Object.keys(LOOK_SPECS) as LookId[];
    for (const look of lookKeys) {
      tasks.push({ label: look, run: () => this.loadCharacterLook(look) });
    }

    for (const prop of CORE_PROPS) {
      tasks.push({
        label: prop,
        run: async () => {
          const entry = await this.loadProp(prop);
          this.readyProps.set(prop, entry);
        },
      });
    }

    let done = 0;
    const total = tasks.length;
    onProgress?.(0, 'Loading assets');

    // Run in modest parallel batches to avoid spiking mobile decoders
    const BATCH = 6;
    for (let i = 0; i < tasks.length; i += BATCH) {
      const slice = tasks.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (t) => {
          await t.run();
          done++;
          onProgress?.(done / total, t.label);
        })
      );
    }
  }

  public dispose(): void {
    this.ktx2Loader.dispose();
    this.pmrem.dispose();
  }
}
