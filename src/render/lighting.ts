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

export interface CampfireLightSource {
  pos: THREE.Vector3;
  intensity?: number;
  distance?: number;
  color?: number;
}

export interface FlashlightConeHandle {
  mesh: THREE.Mesh;
  setAlert(alerted: boolean): void;
  setVisible(v: boolean): void;
}

const MAX_SPOTLIGHT_POOL = 6;
const MAX_CAMPFIRE_POOL = 4;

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
  low: 2,
  medium: 3,
  high: 4,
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

    float edgeSoft = pow(abs(dot(n, v)), 0.78);
    float nearFade = smoothstep(0.0, 0.05, vDist);
    float farFade = pow(1.0 - smoothstep(0.16, 1.0, vDist), 1.30);
    float mist = 0.93 + 0.07 * sin(vDist * 16.0 - uTime * 3.4);
    float rimHint = smoothstep(0.93, 0.985, vDist) * (1.0 - smoothstep(0.985, 1.0, vDist)) * 0.25;

    vec3 beamCol = mix(uColor * 1.25, uColor, smoothstep(0.0, 0.4, vDist));
    float alpha = (nearFade * farFade * edgeSoft * mist + rimHint * edgeSoft) * uOpacity;
    gl_FragColor = vec4(beamCol, alpha);
  }
`;

/**
 * Crisp, vivid moonlit-twilight indie-console lighting rig (Firewatch night / Tunic / Dredge feel):
 * - Bright readable twilight-blue sky (#233a5c) & crisp atmospheric mist (never pitch black!)
 * - Strong cool HemisphereLight + silver-blue Moonlight + warm golden bounce fill
 * - Pooled real SpotLights for flashlights/watchtowers + pooled flickering Campfire PointLights
 */
export class DynamicLightingRig {
  private readonly scene: THREE.Scene;
  private quality: GraphicsQuality;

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
  private elapsed = 0;

  private readonly rainBoxHalf = 32;
  private readonly rainHeight = 16;

  constructor(scene: THREE.Scene, quality: GraphicsQuality) {
    this.scene = scene;
    this.quality = quality;

    // Vivid moonlit-twilight sky & clearer atmospheric mist
    scene.background = new THREE.Color(0x233a5c);
    scene.fog = new THREE.FogExp2(0x233a5c, 0.0085);

    // Bright readable cool slate-blue ambient hemisphere fill (zero black mud!)
    this.hemiLight = new THREE.HemisphereLight(0x8bbbf5, 0x364a62, 1.55);
    this.hemiLight.position.set(0, 34, 0);
    scene.add(this.hemiLight);

    // Strong silver-blue moonlight casting clean soft shadows across large outposts
    this.moonLight = new THREE.DirectionalLight(0xd2e7ff, 1.85);
    this.moonLight.position.set(-22, 36, -18);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.bias = -0.0007;
    this.moonLight.shadow.normalBias = 0.032;
    const d = 36;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.camera.near = 4;
    this.moonLight.shadow.camera.far = 100;
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Warm golden rim/bounce fill light for stylized indie-console depth & silhouette pop
    this.warmBounceLight = new THREE.DirectionalLight(0xffd28a, 0.56);
    this.warmBounceLight.position.set(24, 16, 22);
    scene.add(this.warmBounceLight);

    // Pre-allocate pooled SpotLights
    for (let i = 0; i < MAX_SPOTLIGHT_POOL; i++) {
      const spot = new THREE.SpotLight(0xffbe55, 0, 18, Math.PI / 5, 0.62, 1.3);
      spot.visible = false;
      spot.castShadow = false;
      scene.add(spot);
      scene.add(spot.target);
      this.spotPool.push(spot);
    }

    // Pre-allocate pooled warm flickering Campfire PointLights
    for (let i = 0; i < MAX_CAMPFIRE_POOL; i++) {
      const fire = new THREE.PointLight(0xff8c32, 0, 12, 1.4);
      fire.visible = false;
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
    for (let i = spotBudget; i < this.spotPool.length; i++) {
      this.spotPool[i].visible = false;
      this.spotPool[i].intensity = 0;
    }

    const fireBudget = CAMPFIRE_BUDGET_BY_QUALITY[quality];
    for (let i = fireBudget; i < this.campfirePool.length; i++) {
      this.campfirePool[i].visible = false;
      this.campfirePool[i].intensity = 0;
    }

    this.buildRain(RAIN_COUNT_BY_QUALITY[quality]);
  }

  public setQuality(quality: GraphicsQuality): void {
    if (quality === this.quality) return;
    this.applyQuality(quality);
  }

  /**
   * Creates a soft volumetric additive flashlight/floodlight cone extending along local +Z
   * from apex (0,0,0) to z = range matching exact stealth detection geometry.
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
        mat.uniforms.uOpacity.value = alerted ? 0.54 : 0.36;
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
        const flicker =
          0.86 +
          0.11 * Math.sin(this.elapsed * 9.5 + idx * 2.1) +
          0.07 * Math.sin(this.elapsed * 17.3 + idx * 4.7);
        fire.visible = true;
        fire.position.set(
          s.pos.x + Math.sin(this.elapsed * 6.2 + idx) * 0.06,
          Math.max(0.85, s.pos.y + 0.85),
          s.pos.z + Math.cos(this.elapsed * 7.1 + idx) * 0.06
        );
        fire.color.setHex(s.color ?? 0xff8c32);
        fire.intensity = (s.intensity ?? 9.5) * flicker;
        fire.distance = s.distance ?? 12.5;
      } else {
        fire.visible = false;
        fire.intensity = 0;
      }
    }
  }

  public update(dt: number, focusPos: THREE.Vector3): void {
    const clampedDt = Math.min(dt, 0.1);
    this.elapsed += clampedDt;

    this.moonLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.moonLight.target.updateMatrixWorld();
    this.moonLight.position.set(focusPos.x - 22, 36, focusPos.z - 18);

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
  }
}
