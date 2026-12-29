import * as THREE from 'three';
import type { BiomeTheme, GraphicsQuality, WeatherTimeId } from '../types';
import { WEATHER_PRESETS } from '../data/weather';
import { sound } from './audio';
import { NightSkyDome } from './skyDome';

export interface SpotlightSource {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  color: number;
  intensity: number;
  angle: number;
  distance: number;
}

export interface CampfireLightSource {
  pos: THREE.Vector3;
  intensity?: number;
  distance?: number;
  color?: number;
  flicker?: boolean;
}

export interface FlashlightConeHandle {
  mesh: THREE.Mesh;
  setAlert(alerted: boolean): void;
  setVisible(v: boolean): void;
}

export interface FlashlightConeOptions {
  /** Keeps flashlight beams atmospheric & realistic instead of towering domes into the sky */
  verticalScale?: number;
  /** Visual beam shaft max half-angle (degrees); ground wedge still reflects true detection width */
  maxBeamAngleDeg?: number;
  /** Base volumetric shaft opacity */
  opacity?: number;
  /** Optional ground-projected stealth wedge offset below apex (e.g. -1.16 for hand flashlights) */
  groundOffsetY?: number | null;
}

const MAX_SPOTLIGHT_POOL = 6;
const MAX_CAMPFIRE_POOL = 6;

const RAIN_COUNT_BY_QUALITY: Record<GraphicsQuality, number> = {
  low: 220,
  medium: 520,
  high: 960,
};
const SPOT_BUDGET_BY_QUALITY: Record<GraphicsQuality, number> = {
  low: 2,
  medium: 4,
  high: 6,
};
const CAMPFIRE_BUDGET_BY_QUALITY: Record<GraphicsQuality, number> = {
  low: 3,
  medium: 5,
  high: 6,
};
const SHADOW_SIZE_BY_QUALITY: Record<GraphicsQuality, number> = {
  low: 512,
  medium: 1024,
  high: 2048,
};

function createRainStreakTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(8, 0, 8, 64);
    grad.addColorStop(0, 'rgba(196, 224, 255, 0)');
    grad.addColorStop(0.32, 'rgba(214, 238, 255, 0.50)');
    grad.addColorStop(0.84, 'rgba(238, 248, 255, 0.80)');
    grad.addColorStop(1, 'rgba(238, 248, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(6, 0, 4, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const CONE_VERTEX_SHADER = /* glsl */ `
  varying float vDist;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  uniform float uRange;

  void main() {
    vDist = clamp(position.z / max(0.001, uRange), 0.0, 1.0);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CONE_FRAGMENT_SHADER = /* glsl */ `
  varying float vDist;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;

  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);

    // Tight soft-fresnel rain-mist shaft (no hard polygonal cone silhouettes!)
    float edgeSoft = pow(abs(dot(n, v)), 1.55);
    float nearFade = smoothstep(0.0, 0.08, vDist);
    float farFade = pow(1.0 - smoothstep(0.08, 1.0, vDist), 1.85);
    float mist = 0.90 + 0.10 * sin(vDist * 18.0 - uTime * 3.6);

    vec3 beamCol = mix(uColor * 1.18, uColor * 0.85, smoothstep(0.0, 0.55, vDist));
    float alpha = nearFade * farFade * edgeSoft * mist * uOpacity;
    gl_FragColor = vec4(beamCol, alpha);
  }
`;

const WEDGE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vLocal;
  uniform float uRange;
  void main() {
    vLocal = vec2(position.x, position.z) / max(0.001, uRange);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WEDGE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vLocal;
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    float r = length(vLocal);
    float nearFade = smoothstep(0.03, 0.12, r);
    float farFade = pow(1.0 - smoothstep(0.18, 1.0, r), 1.35);
    float edgeArc = smoothstep(0.92, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r)) * 0.65;
    float alpha = (nearFade * farFade * 0.72 + edgeArc) * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * Crisp moonlit-twilight atmospheric lighting rig (Firewatch / ethanplusai/zombies feel):
 * - Procedural NightSkyDome with drifting clouds, moon halo, sodium horizon glow & lightning
 * - Expanded shadow frustum & readable fog tuned for large 92m-114m strongholds
 * - Pooled real SpotLights for flashlights/watchtowers + pooled warm PointLights (campfires & streetlamps)
 */
export class DynamicLightingRig {
  private readonly scene: THREE.Scene;
  private quality: GraphicsQuality;

  private readonly skyDome: NightSkyDome;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly warmBounceLight: THREE.DirectionalLight;
  private readonly spotPool: THREE.SpotLight[] = [];
  private readonly campfirePool: THREE.PointLight[] = [];

  private rainPoints: THREE.Points | null = null;
  private rainPositions: Float32Array | null = null;
  private rainVelocities: Float32Array | null = null;
  private readonly rainTexture: THREE.CanvasTexture;
  private readonly rainMaterial: THREE.PointsMaterial;

  private readonly coneMaterials: THREE.ShaderMaterial[] = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private elapsed = 0;

  private readonly rainBoxHalf = 36;
  private readonly rainHeight = 18;

  constructor(scene: THREE.Scene, quality: GraphicsQuality) {
    this.scene = scene;
    this.quality = quality;

    // Matching deep twilight horizon fog + procedural animated night sky dome
    scene.background = new THREE.Color(0x162438);
    scene.fog = new THREE.FogExp2(0x162438, 0.0068);
    this.skyDome = new NightSkyDome(scene);

    // Readable cool slate-blue ambient hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0x8bbbf5, 0x33465c, 1.5);
    this.hemiLight.position.set(0, 42, 0);
    scene.add(this.hemiLight);

    // Silver-blue moonlight casting soft shadows across expanded 92m-114m compounds
    this.moonLight = new THREE.DirectionalLight(0xd2e7ff, 1.85);
    this.moonLight.position.set(-30, 48, -26);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.bias = -0.0007;
    this.moonLight.shadow.normalBias = 0.036;
    const d = 58;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.camera.near = 4;
    this.moonLight.shadow.camera.far = 140;
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Warm golden rim/bounce fill light
    this.warmBounceLight = new THREE.DirectionalLight(0xffcf88, 0.52);
    this.warmBounceLight.position.set(32, 20, 28);
    scene.add(this.warmBounceLight);

    // Pre-allocate pooled SpotLights
    for (let i = 0; i < MAX_SPOTLIGHT_POOL; i++) {
      const spot = new THREE.SpotLight(0xffbe55, 0, 22, Math.PI / 5, 0.62, 1.3);
      spot.castShadow = false;
      scene.add(spot);
      scene.add(spot.target);
      this.spotPool.push(spot);
    }

    // Pre-allocate pooled warm PointLights (campfires + sodium lamp poles)
    for (let i = 0; i < MAX_CAMPFIRE_POOL; i++) {
      const fire = new THREE.PointLight(0xff9b40, 0, 18, 1.35);
      scene.add(fire);
      this.campfirePool.push(fire);
    }

    this.rainTexture = createRainStreakTexture();
    this.rainMaterial = new THREE.PointsMaterial({
      map: this.rainTexture,
      color: 0xd8eeff,
      size: 0.42,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.applyQuality(quality);
  }

  private buildRain(count: number): void {
    if (this.rainPoints) {
      this.scene.remove(this.rainPoints);
      this.rainPoints.geometry.dispose();
      this.rainPoints = null;
    }

    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count);
    const span = this.rainBoxHalf * 2;

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * span;
      positions[i * 3 + 1] = Math.random() * this.rainHeight;
      positions[i * 3 + 2] = (Math.random() - 0.5) * span;
      velocities[i] = 14 + Math.random() * 8;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const pts = new THREE.Points(geo, this.rainMaterial);
    pts.frustumCulled = false;
    this.scene.add(pts);

    this.rainPoints = pts;
    this.rainPositions = positions;
    this.rainVelocities = velocities;
  }

  private applyQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const shadowSize = SHADOW_SIZE_BY_QUALITY[quality];
    this.moonLight.shadow.mapSize.set(shadowSize, shadowSize);
    if (this.moonLight.shadow.map) {
      this.moonLight.shadow.map.dispose();
      this.moonLight.shadow.map = null;
    }

    const spotBudget = SPOT_BUDGET_BY_QUALITY[quality];
    for (let i = 0; i < this.spotPool.length; i++) {
      this.spotPool[i].visible = i < spotBudget;
      if (i >= spotBudget) this.spotPool[i].intensity = 0;
    }

    const fireBudget = CAMPFIRE_BUDGET_BY_QUALITY[quality];
    for (let i = 0; i < this.campfirePool.length; i++) {
      this.campfirePool[i].visible = i < fireBudget;
      if (i >= fireBudget) this.campfirePool[i].intensity = 0;
    }

    this.buildRain(RAIN_COUNT_BY_QUALITY[quality]);
  }

  public setQuality(quality: GraphicsQuality): void {
    if (quality === this.quality) return;
    this.applyQuality(quality);
  }

  /**
   * Re-skins sky, fog, moon, bounce fill, and rain tint per outpost biome without creating new lights
   * (preserves shader program invariance: programsDelta === 0).
   */
  public applyBiomeTheme(theme: BiomeTheme = 'lumberyard'): void {
    const presets: Record<
      BiomeTheme,
      {
        bg: number;
        fogDensity: number;
        moonColor: number;
        moonInt: number;
        hemiSky: number;
        hemiGround: number;
        hemiInt: number;
        bounceColor: number;
        bounceInt: number;
        rainColor: number;
        rainOpacity: number;
        skyCoverage: number;
      }
    > = {
      detention: {
        bg: 0x112233,
        fogDensity: 0.0074,
        moonColor: 0xdceeff,
        moonInt: 2.0,
        hemiSky: 0x86c5f4,
        hemiGround: 0x263848,
        hemiInt: 1.48,
        bounceColor: 0x7dd3fc,
        bounceInt: 0.48,
        rainColor: 0xe0f2fe,
        rainOpacity: 0.34,
        skyCoverage: 0.56,
      },
      lumberyard: {
        bg: 0x162426,
        fogDensity: 0.0072,
        moonColor: 0xcbe0f2,
        moonInt: 1.75,
        hemiSky: 0x88b4cc,
        hemiGround: 0x333c32,
        hemiInt: 1.45,
        bounceColor: 0xffc67d,
        bounceInt: 0.58,
        rainColor: 0xd6e8f2,
        rainOpacity: 0.26,
        skyCoverage: 0.52,
      },
      strip_mall: {
        bg: 0x1a1630,
        fogDensity: 0.0068,
        moonColor: 0xd4c8ff,
        moonInt: 1.72,
        hemiSky: 0x9b8be8,
        hemiGround: 0x382848,
        hemiInt: 1.5,
        bounceColor: 0xf472b6,
        bounceInt: 0.62,
        rainColor: 0xe9d5ff,
        rainOpacity: 0.30,
        skyCoverage: 0.48,
      },
      suburban: {
        bg: 0x131d32,
        fogDensity: 0.0062,
        moonColor: 0xd8e6ff,
        moonInt: 1.88,
        hemiSky: 0x89b1e8,
        hemiGround: 0x2e3b4e,
        hemiInt: 1.42,
        bounceColor: 0xfde68a,
        bounceInt: 0.44,
        rainColor: 0xcbd5e1,
        rainOpacity: 0.20,
        skyCoverage: 0.44,
      },
      substation: {
        bg: 0x0f1f38,
        fogDensity: 0.0078,
        moonColor: 0x9ee7ff,
        moonInt: 1.9,
        hemiSky: 0x5ca4e8,
        hemiGround: 0x1f2f45,
        hemiInt: 1.46,
        bounceColor: 0x22d3ee,
        bounceInt: 0.66,
        rainColor: 0xbae6fd,
        rainOpacity: 0.36,
        skyCoverage: 0.68,
      },
      industrial: {
        bg: 0x241c1a,
        fogDensity: 0.0080,
        moonColor: 0xffd7b0,
        moonInt: 1.68,
        hemiSky: 0xb08b72,
        hemiGround: 0x3b2c25,
        hemiInt: 1.44,
        bounceColor: 0xf97316,
        bounceInt: 0.68,
        rainColor: 0xfde6cc,
        rainOpacity: 0.25,
        skyCoverage: 0.62,
      },
    };

    const p = presets[theme] ?? presets.lumberyard;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(p.bg);
    } else {
      this.scene.background = new THREE.Color(p.bg);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(p.bg);
      this.scene.fog.density = p.fogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(p.bg, p.fogDensity);
    }
    this.skyDome.setBiomePalette(p.bg, p.moonColor, p.skyCoverage);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiInt;
    this.hemiLight.userData.baseIntensity = p.hemiInt;
    this.moonLight.color.setHex(p.moonColor);
    this.moonLight.intensity = p.moonInt;
    this.warmBounceLight.color.setHex(p.bounceColor);
    this.warmBounceLight.intensity = p.bounceInt;
    this.rainMaterial.color.setHex(p.rainColor);
    this.rainMaterial.opacity = p.rainOpacity;
  }

  /** Applies one of the 4 dynamic time-of-day / weather moods without adding lights (programsDelta === 0). */
  public applyWeatherPreset(weatherId: WeatherTimeId): void {
    const preset = WEATHER_PRESETS[weatherId] ?? WEATHER_PRESETS.blackout_night;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(preset.fogColor);
    } else {
      this.scene.background = new THREE.Color(preset.fogColor);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(preset.fogColor);
      this.scene.fog.density = preset.fogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
    }
    this.skyDome.applyWeatherPreset(preset);
    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiInt;
    this.hemiLight.userData.baseIntensity = preset.hemiInt;
    this.moonLight.color.setHex(preset.moonColor);
    this.moonLight.intensity = preset.moonInt;
    this.moonLight.position.set(preset.moonDir[0] * 55, Math.max(18, preset.moonDir[1] * 60), preset.moonDir[2] * 55);
    this.warmBounceLight.color.setHex(preset.bounceColor);
    this.warmBounceLight.intensity = preset.bounceInt;
    this.rainMaterial.color.setHex(preset.rainColor);
    this.rainMaterial.opacity = preset.rainOpacity;
  }

  /** Dims ambient hemisphere fill when a compound generator is cut during a raid. */
  public setBlackout(active: boolean): void {
    const base = typeof this.hemiLight.userData.baseIntensity === 'number'
      ? this.hemiLight.userData.baseIntensity
      : 1.45;
    this.hemiLight.intensity = active ? base * 0.72 : base;
  }

  /**
   * Creates a realistic atmospheric volumetric flashlight/floodlight shaft extending along local +Z
   * (flattened vertically so beams never form cartoon domes in the sky) plus an optional soft
   * ground-projected stealth vision wedge on the wet asphalt.
   */
  public createFlashlightCone(
    range: number,
    halfAngleDeg: number,
    colorHex = 0xffcf88,
    opts?: FlashlightConeOptions
  ): FlashlightConeHandle {
    const safeRange = Math.max(0.5, range);
    const maxAngle = opts?.maxBeamAngleDeg ?? 16;
    const visualHalfRad = THREE.MathUtils.degToRad(Math.max(4, Math.min(maxAngle, halfAngleDeg)));
    const radius = Math.tan(visualHalfRad) * safeRange;
    const verticalScale = opts?.verticalScale ?? 0.34;
    const baseOpacity = opts?.opacity ?? 0.16;
    const alertOpacity = Math.min(0.32, baseOpacity * 1.65);

    const geo = new THREE.ConeGeometry(radius, safeRange, 28, 1, true);
    geo.translate(0, -safeRange * 0.5, 0);
    geo.rotateX(-Math.PI * 0.5);
    geo.scale(1, verticalScale, 1);

    const baseColor = new THREE.Color(colorHex);
    const alertColor = new THREE.Color(0xef4444);

    const mat = new THREE.ShaderMaterial({
      vertexShader: CONE_VERTEX_SHADER,
      fragmentShader: CONE_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: baseColor.clone() },
        uOpacity: { value: baseOpacity },
        uRange: { value: safeRange },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.coneMaterials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;

    let wedgeMat: THREE.ShaderMaterial | null = null;
    if (opts?.groundOffsetY != null) {
      const trueHalfRad = THREE.MathUtils.degToRad(Math.max(5, Math.min(72, halfAngleDeg)));
      const wedgeSegs = 18;
      const verts: number[] = [];
      for (let i = 0; i < wedgeSegs; i++) {
        const a0 = -trueHalfRad + (i / wedgeSegs) * trueHalfRad * 2;
        const a1 = -trueHalfRad + ((i + 1) / wedgeSegs) * trueHalfRad * 2;
        verts.push(
          0, 0, 0,
          Math.sin(a0) * safeRange, 0, Math.cos(a0) * safeRange,
          Math.sin(a1) * safeRange, 0, Math.cos(a1) * safeRange
        );
      }
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      wedgeMat = new THREE.ShaderMaterial({
        vertexShader: WEDGE_VERTEX_SHADER,
        fragmentShader: WEDGE_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: baseColor.clone() },
          uOpacity: { value: 0.14 },
          uRange: { value: safeRange },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.coneMaterials.push(wedgeMat);
      const wedgeMesh = new THREE.Mesh(wGeo, wedgeMat);
      wedgeMesh.position.y = opts.groundOffsetY;
      wedgeMesh.renderOrder = 3;
      wedgeMesh.frustumCulled = false;
      mesh.add(wedgeMesh);
    }

    return {
      mesh,
      setAlert(alerted: boolean) {
        mat.uniforms.uColor.value.copy(alerted ? alertColor : baseColor);
        mat.uniforms.uOpacity.value = alerted ? alertOpacity : baseOpacity;
        if (wedgeMat) {
          wedgeMat.uniforms.uColor.value.copy(alerted ? alertColor : baseColor);
          wedgeMat.uniforms.uOpacity.value = alerted ? 0.24 : 0.14;
        }
      },
      setVisible(v: boolean) {
        mesh.visible = v;
      },
    };
  }

  /**
   * Dynamically assigns pooled real Three.js SpotLights to the light sources closest to focusPos.
   */
  public updateSpotlightPool(sources: SpotlightSource[], focusPos: THREE.Vector3): void {
    const budget = SPOT_BUDGET_BY_QUALITY[this.quality];

    const ranked = sources
      .filter((s) => s.intensity > 0.01 && s.distance > 0.1)
      .map((s) => {
        const dx = s.pos.x - focusPos.x;
        const dz = s.pos.z - focusPos.z;
        return { s, distSq: dx * dx + dz * dz };
      })
      .sort((a, b) => a.distSq - b.distSq);

    const activeCount = Math.min(budget, ranked.length);

    for (let i = 0; i < this.spotPool.length; i++) {
      const spot = this.spotPool[i];
      if (i < activeCount) {
        const src = ranked[i].s;
        spot.position.copy(src.pos);
        spot.target.position.copy(src.target);
        spot.target.updateMatrixWorld();
        spot.color.setHex(src.color);
        spot.intensity = src.intensity;
        spot.angle = Math.max(0.08, Math.min(Math.PI * 0.48, src.angle));
        spot.distance = src.distance;
        spot.penumbra = 0.62;
      } else {
        spot.intensity = 0;
      }
    }
  }

  /**
   * Dynamically assigns pooled warm flickering campfire PointLights to campfires closest to focusPos.
   */
  public updateCampfirePool(sources: CampfireLightSource[], focusPos: THREE.Vector3): void {
    const budget = CAMPFIRE_BUDGET_BY_QUALITY[this.quality];

    const ranked = sources
      .map((s, idx) => {
        const dx = s.pos.x - focusPos.x;
        const dz = s.pos.z - focusPos.z;
        return { s, idx, distSq: dx * dx + dz * dz };
      })
      .sort((a, b) => a.distSq - b.distSq);

    const activeCount = Math.min(budget, ranked.length);

    for (let i = 0; i < this.campfirePool.length; i++) {
      const fire = this.campfirePool[i];
      if (i < activeCount) {
        const { s, idx } = ranked[i];
        const useFlicker = s.flicker !== false;
        const flicker = useFlicker
          ? 0.86 +
            0.11 * Math.sin(this.elapsed * 9.5 + idx * 2.1) +
            0.07 * Math.sin(this.elapsed * 17.3 + idx * 4.7)
          : 0.96 + 0.04 * Math.sin(this.elapsed * 2.4 + idx * 1.7);
        fire.position.set(
          s.pos.x + (useFlicker ? Math.sin(this.elapsed * 6.2 + idx) * 0.06 : 0),
          useFlicker ? Math.max(0.85, s.pos.y + 0.85) : s.pos.y,
          s.pos.z + (useFlicker ? Math.cos(this.elapsed * 7.1 + idx) * 0.06 : 0)
        );
        fire.color.setHex(s.color ?? 0xff8c32);
        fire.intensity = (s.intensity ?? 9.5) * flicker;
        fire.distance = s.distance ?? 12.5;
      } else {
        fire.intensity = 0;
      }
    }
  }

  public update(dt: number, focusPos: THREE.Vector3): void {
    const clampedDt = Math.min(dt, 0.1);
    this.elapsed += clampedDt;
    this.skyDome.update(clampedDt);
    if (this.skyDome.consumeFlashTrigger()) {
      sound.playThunder();
    }
    const flash = this.skyDome.getFlashIntensity();
    this.moonLight.intensity = 1.85 + flash * 0.95;

    this.moonLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.moonLight.target.updateMatrixWorld();
    this.moonLight.position.set(focusPos.x - 30, 48, focusPos.z - 26);

    for (let i = 0; i < this.coneMaterials.length; i++) {
      if (this.coneMaterials[i].uniforms.uTime) {
        this.coneMaterials[i].uniforms.uTime.value = this.elapsed;
      }
    }

    if (this.rainPoints && this.rainPositions && this.rainVelocities) {
      const pos = this.rainPositions;
      const vel = this.rainVelocities;
      const count = vel.length;
      const half = this.rainBoxHalf;
      const span = half * 2;
      const windX = 1.6 * clampedDt;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        pos[idx] += windX;
        pos[idx + 1] -= vel[i] * clampedDt;

        if (pos[idx + 1] < 0) {
          pos[idx + 1] += this.rainHeight;
          pos[idx] = focusPos.x + (Math.random() - 0.5) * span;
          pos[idx + 2] = focusPos.z + (Math.random() - 0.5) * span;
        } else {
          const dx = pos[idx] - focusPos.x;
          const dz = pos[idx + 2] - focusPos.z;
          if (dx > half) pos[idx] -= span;
          else if (dx < -half) pos[idx] += span;
          if (dz > half) pos[idx + 2] -= span;
          else if (dz < -half) pos[idx + 2] += span;
        }
      }
      const attr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
  }

  /**
   * Bakes a crisp procedural nocturnal environment map (cool twilight zenith + moon halo +
   * warm sodium horizon light pools + dark damp ground bounce) via PMREMGenerator so wet
   * puddles, concrete barriers, and weapon metals reflect the night sky cleanly without WebGL stalls.
   */
  public bakeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
    if (this.envRenderTarget) {
      return this.envRenderTarget.texture;
    }
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x0f1a2a);

      // Twilight sky dome gradient
      const skyGeo = new THREE.SphereGeometry(20, 16, 12);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, -1.0, 1.0);
            vec3 ground = vec3(0.05, 0.08, 0.12);
            vec3 horizon = vec3(0.20, 0.28, 0.42);
            vec3 zenith = vec3(0.08, 0.16, 0.30);
            vec3 col = h >= 0.0 ? mix(horizon, zenith, pow(h, 0.6)) : mix(horizon * 0.55, ground, pow(-h, 0.5));
            // Subtle cool moon highlight
            float moon = pow(max(dot(vDir, normalize(vec3(-0.45, 0.68, -0.55))), 0.0), 48.0);
            col += vec3(0.85, 0.95, 1.15) * moon * 2.4;
            // Warm sodium streetlamp horizon glows
            float lamp1 = pow(max(dot(vDir, normalize(vec3(0.7, 0.12, -0.6))), 0.0), 14.0);
            float lamp2 = pow(max(dot(vDir, normalize(vec3(-0.6, 0.10, 0.7))), 0.0), 14.0);
            col += vec3(1.0, 0.62, 0.22) * (lamp1 + lamp2) * 1.45;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const skyMesh = new THREE.Mesh(skyGeo, skyMat);
      envScene.add(skyMesh);

      const rt = pmrem.fromScene(envScene, 0.04);
      this.envRenderTarget = rt;
      this.scene.environment = rt.texture;
      this.scene.environmentIntensity = 1.1;

      skyGeo.dispose();
      skyMat.dispose();
      pmrem.dispose();
      return rt.texture;
    } catch {
      return null;
    }
  }

  public dispose(): void {
    this.skyDome.dispose();
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.moonLight);
    this.scene.remove(this.moonLight.target);
    this.scene.remove(this.warmBounceLight);

    for (const spot of this.spotPool) {
      this.scene.remove(spot);
      this.scene.remove(spot.target);
      spot.dispose();
    }
    this.spotPool.length = 0;

    for (const fire of this.campfirePool) {
      this.scene.remove(fire);
      fire.dispose();
    }
    this.campfirePool.length = 0;

    if (this.rainPoints) {
      this.scene.remove(this.rainPoints);
      this.rainPoints.geometry.dispose();
      this.rainPoints = null;
    }
    this.rainMaterial.dispose();
    this.rainTexture.dispose();

    for (const mat of this.coneMaterials) {
      mat.dispose();
    }
    this.coneMaterials.length = 0;

    if (this.envRenderTarget) {
      if (this.scene.environment === this.envRenderTarget.texture) {
        this.scene.environment = null;
      }
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
  }
}
