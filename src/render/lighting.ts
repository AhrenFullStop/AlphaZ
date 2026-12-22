import * as THREE from 'three';
import type { GraphicsQuality } from '../types';

export interface SpotlightSource {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  color: number;
  intensity: number;
  angle: number;
  distance: number;
}

export interface FlashlightConeHandle {
  mesh: THREE.Mesh;
  setAlert(alerted: boolean): void;
  setVisible(v: boolean): void;
}

const MAX_SPOTLIGHT_POOL = 6;
const RAIN_COUNT_BY_QUALITY: Record<GraphicsQuality, number> = {
  low: 240,
  medium: 560,
  high: 1020,
};
const SPOT_BUDGET_BY_QUALITY: Record<GraphicsQuality, number> = {
  low: 2,
  medium: 4,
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
    grad.addColorStop(0, 'rgba(176, 214, 255, 0)');
    grad.addColorStop(0.32, 'rgba(202, 232, 255, 0.52)');
    grad.addColorStop(0.84, 'rgba(232, 246, 255, 0.82)');
    grad.addColorStop(1, 'rgba(232, 246, 255, 0)');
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

    // Soft painterly grazing-angle edge fade
    float edgeSoft = pow(abs(dot(n, v)), 0.78);

    // Bright warm core near lens tapering gently out to full stealth detection range
    float nearFade = smoothstep(0.0, 0.05, vDist);
    float farFade = pow(1.0 - smoothstep(0.16, 1.0, vDist), 1.32);

    // Subtle rain-mist shimmer moving through beam
    float mist = 0.93 + 0.07 * sin(vDist * 16.0 - uTime * 3.4);

    // Subtle soft arc at the exact outer detection perimeter
    float rimHint = smoothstep(0.93, 0.985, vDist) * (1.0 - smoothstep(0.985, 1.0, vDist)) * 0.24;

    // Warm brighter core near apex
    vec3 beamCol = mix(uColor * 1.25, uColor, smoothstep(0.0, 0.4, vDist));
    float alpha = (nearFade * farFade * edgeSoft * mist + rimHint * edgeSoft) * uOpacity;
    gl_FragColor = vec4(beamCol, alpha);
  }
`;

/**
 * Twilight-indigo dynamic lighting rig matching 01_scout_lighting_keyart.jpg &
 * 02_heist_blueprint_view.jpg:
 * - Rich twilight-indigo atmosphere (NEVER crushed pitch black!)
 * - Crisp cool blue-teal moonlight + soft atmospheric mist
 * - Warm golden-amber volumetric flashlight/floodlight beams (#ffbe55)
 * - Pooled real SpotLights for wet-asphalt specular reflections at 60fps mobile
 */
export class DynamicLightingRig {
  private readonly scene: THREE.Scene;
  private quality: GraphicsQuality;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly spotPool: THREE.SpotLight[] = [];

  private rainPoints: THREE.Points | null = null;
  private rainPositions: Float32Array | null = null;
  private rainVelocities: Float32Array | null = null;
  private readonly rainTexture: THREE.CanvasTexture;
  private readonly rainMaterial: THREE.PointsMaterial;

  private readonly coneMaterials: THREE.ShaderMaterial[] = [];
  private elapsed = 0;

  private readonly rainBoxHalf = 30;
  private readonly rainHeight = 16;

  constructor(scene: THREE.Scene, quality: GraphicsQuality) {
    this.scene = scene;
    this.quality = quality;

    // Rich twilight-indigo night sky & soft atmospheric mist (matches 01_scout_lighting_keyart.jpg)
    scene.background = new THREE.Color(0x18263c);
    scene.fog = new THREE.FogExp2(0x19273d, 0.0112);

    // Bright readable cool twilight sky / slate-blue wet ground fill
    this.hemiLight = new THREE.HemisphereLight(0x4f739e, 0x1d2838, 0.98);
    this.hemiLight.position.set(0, 32, 0);
    scene.add(this.hemiLight);

    // Crisp cool blue-white moonlight casting soft shadows across bigger compounds
    this.moonLight = new THREE.DirectionalLight(0xb8d8ff, 1.48);
    this.moonLight.position.set(-20, 34, -16);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.bias = -0.0007;
    this.moonLight.shadow.normalBias = 0.032;
    const d = 34;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.camera.near = 4;
    this.moonLight.shadow.camera.far = 96;
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Cool teal-blue moonlight rim light separating hedges, planks, and character silhouettes
    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.48);
    this.rimLight.position.set(22, 16, 24);
    scene.add(this.rimLight);

    // Pre-allocate pooled golden-amber SpotLights for watchtowers, guards, and porch pools
    for (let i = 0; i < MAX_SPOTLIGHT_POOL; i++) {
      const spot = new THREE.SpotLight(0xffbe55, 0, 18, Math.PI / 5, 0.62, 1.3);
      spot.visible = false;
      spot.castShadow = false;
      scene.add(spot);
      scene.add(spot.target);
      this.spotPool.push(spot);
    }

    // Subtle rain streaks catching twilight moonlight
    this.rainTexture = createRainStreakTexture();
    this.rainMaterial = new THREE.PointsMaterial({
      map: this.rainTexture,
      color: 0xcbe8ff,
      size: 0.42,
      transparent: true,
      opacity: 0.30,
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

    const budget = SPOT_BUDGET_BY_QUALITY[quality];
    for (let i = budget; i < this.spotPool.length; i++) {
      this.spotPool[i].visible = false;
      this.spotPool[i].intensity = 0;
    }

    this.buildRain(RAIN_COUNT_BY_QUALITY[quality]);
  }

  public setQuality(quality: GraphicsQuality): void {
    if (quality === this.quality) return;
    this.applyQuality(quality);
  }

  /**
   * Creates a soft volumetric additive flashlight/floodlight cone extending along local +Z
   * from apex (0,0,0) to z = range with exact radius matching halfAngleDeg.
   */
  public createFlashlightCone(
    range: number,
    halfAngleDeg: number,
    colorHex = 0xffbe55
  ): FlashlightConeHandle {
    const safeRange = Math.max(0.5, range);
    const halfRad = THREE.MathUtils.degToRad(Math.max(4, Math.min(78, halfAngleDeg)));
    const radius = Math.tan(halfRad) * safeRange;

    const geo = new THREE.ConeGeometry(radius, safeRange, 28, 1, true);
    geo.translate(0, -safeRange * 0.5, 0);
    geo.rotateX(-Math.PI * 0.5);

    const baseColor = new THREE.Color(colorHex);
    const alertColor = new THREE.Color(0xef4444);

    const mat = new THREE.ShaderMaterial({
      vertexShader: CONE_VERTEX_SHADER,
      fragmentShader: CONE_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: baseColor.clone() },
        uOpacity: { value: 0.36 },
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

    return {
      mesh,
      setAlert(alerted: boolean) {
        mat.uniforms.uColor.value.copy(alerted ? alertColor : baseColor);
        mat.uniforms.uOpacity.value = alerted ? 0.52 : 0.36;
      },
      setVisible(v: boolean) {
        mesh.visible = v;
      },
    };
  }

  /**
   * Dynamically assigns pooled real Three.js SpotLights (2 / 4 / 6 based on quality)
   * to the light sources closest to focusPos for warm golden-amber reflections on wet asphalt.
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
        spot.visible = true;
        spot.position.copy(src.pos);
        spot.target.position.copy(src.target);
        spot.target.updateMatrixWorld();
        spot.color.setHex(src.color);
        spot.intensity = src.intensity;
        spot.angle = Math.max(0.08, Math.min(Math.PI * 0.48, src.angle));
        spot.distance = src.distance;
        spot.penumbra = 0.62;
      } else {
        spot.visible = false;
        spot.intensity = 0;
      }
    }
  }

  public update(dt: number, focusPos: THREE.Vector3): void {
    const clampedDt = Math.min(dt, 0.1);
    this.elapsed += clampedDt;

    this.moonLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.moonLight.target.updateMatrixWorld();
    this.moonLight.position.set(focusPos.x - 20, 34, focusPos.z - 16);

    for (let i = 0; i < this.coneMaterials.length; i++) {
      this.coneMaterials[i].uniforms.uTime.value = this.elapsed;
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

  public dispose(): void {
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.moonLight);
    this.scene.remove(this.moonLight.target);
    this.scene.remove(this.rimLight);

    for (const spot of this.spotPool) {
      this.scene.remove(spot);
      this.scene.remove(spot.target);
      spot.dispose();
    }
    this.spotPool.length = 0;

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
  }
}
