import * as THREE from 'three';
import type { WeatherPreset } from '../data/weather';

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`;

// Multi-mood atmospheric comic skybox supporting Golden Hour Dusk, Amber Dawn Fog,
// Neon Rainstorm, and Blackout Midnight using one single zero-recompile shader!
const SKY_FRAG = /* glsl */ `
  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  uniform vec3 uZenith;
  uniform vec3 uMidSky;
  uniform vec3 uHorizon;
  uniform vec3 uGlowDir;
  uniform vec3 uFlashDir;
  uniform float uFlash;
  uniform float uTime;
  uniform float uCoverage;
  uniform float uStarStrength;
  uniform float uSunSize;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
      a *= 0.5;
    }
    return s / 0.9375;
  }

  float fbmLow(vec2 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 3; i++) {
      s += a * vnoise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
      a *= 0.5;
    }
    return s / 0.875;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec2 uv = d.xz / (h + 0.14);
    vec2 wind = uTime * vec2(0.012, 0.005);

    float big = fbm(uv * 0.85 + wind);
    float dens = big * 0.72 + fbm(uv * 2.4 + wind * 1.6 + 11.3) * 0.28;
    float cover = smoothstep(uCoverage - 0.18, uCoverage + 0.22, dens);
    float alpha = smoothstep(0.0, 0.36, cover);

    vec2 moonUv = uMoonDir.xz / (max(uMoonDir.y, 0.0) + 0.14);
    vec2 toMoon = moonUv - uv;
    toMoon /= max(length(toMoon), 1e-4);
    float shade = smoothstep(-0.06, 0.16, fbmLow((uv + toMoon * 0.22) * 0.85 + wind) - big);

    float cosM = max(dot(d, uMoonDir), 0.0);
    float discEdge = mix(0.9990, 0.9945, clamp(uSunSize * 0.5, 0.0, 1.0));
    float halo = pow(cosM, 90.0 / max(0.5, uSunSize)) * 1.4 + pow(cosM, 14.0) * 0.42 + pow(cosM, 4.0) * 0.14;

    // 3-band Firewatch-style gradient sky (vivid dusk/fog/rain/night contrast!)
    vec3 lowMix = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
    vec3 sky = mix(lowMix, uZenith, smoothstep(0.22, 0.72, h));
    sky += uMoonColor * (pow(cosM, 180.0 / max(0.5, uSunSize)) * 0.68 + pow(cosM, 8.0) * 0.08);
    sky += uMoonColor * 1.85 * smoothstep(discEdge - 0.0012, discEdge + 0.0005, cosM);

    // Crisp stars only in darker sky moods
    if (h > 0.08 && uStarStrength > 0.01) {
      vec2 sg = floor(d.xz / (h + 0.12) * 110.0);
      float st = hash21(sg);
      if (st > 0.9942) {
        sky += vec3(0.82, 0.90, 1.0) * uStarStrength * (1.0 - alpha) * smoothstep(0.08, 0.35, h) * 0.52;
      }
    }

    // Stylized banded clouds echoing graphic-novel skies
    float bandCloud = floor((1.0 - 0.55 * shade) * 3.0 + 0.2) / 3.0;
    float through = exp(-cover * cover * 3.4);
    vec3 cloudBase = mix(uMidSky * 1.05, uHorizon * 1.05, 0.42);
    vec3 cloud = mix(cloudBase * 0.65, cloudBase * 1.18, bandCloud) + uMoonColor * (halo * through * 0.72 + 0.08 * through);

    vec3 glowTint = mix(vec3(1.0, 0.52, 0.20), uHorizon, 0.45);
    float town = 0.5 + 0.5 * pow(max(dot(normalize(d.xz + 1e-5), normalize(uGlowDir.xz)), 0.0), 2.0);
    cloud += glowTint * 0.16 * exp(-h * 3.8) * town * (0.45 + 0.55 * cover);

    // Distant sheet lightning cell
    float cell = smoothstep(0.32, 0.72, fbmLow(uv * 0.7 + 31.7));
    float lobe = max(dot(d, uFlashDir), 0.0);
    lobe = pow(lobe, 4.0) * (0.35 + 0.65 * lobe * lobe);
    vec3 bolt = vec3(0.75, 0.88, 1.0) * uFlash * (0.04 + 1.15 * lobe * (0.25 + 0.75 * cell));
    cloud += bolt * (0.35 + 0.65 * exp(-cover * cover * 1.7));
    sky += bolt * 0.12;

    vec3 col = mix(sky, cloud, alpha * 0.86);
    vec3 horizon = uHorizon + bolt * 0.18;
    col = mix(col, horizon, exp(-h * 8.5));
    col = mix(col, horizon * 0.48, smoothstep(0.0, -0.14, d.y));
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

export class NightSkyDome {
  public readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly geo: THREE.BoxGeometry;

  private elapsed = 0;
  private nextFlashTimer = 14 + Math.random() * 14;
  private flash = 0;
  private flashTriggered = false;

  constructor(scene: THREE.Scene) {
    this.geo = new THREE.BoxGeometry(2, 2, 2);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uMoonDir: { value: new THREE.Vector3(-0.46, 0.56, -0.68).normalize() },
        uMoonColor: { value: new THREE.Color(0x9bc0f7) },
        uZenith: { value: new THREE.Color(0x060b18) },
        uMidSky: { value: new THREE.Color(0x101c33) },
        uHorizon: { value: new THREE.Color(0x1b304d) },
        uGlowDir: { value: new THREE.Vector3(0.55, 0.08, -0.82).normalize() },
        uFlashDir: { value: new THREE.Vector3(0.4, 0.35, -0.85).normalize() },
        uFlash: { value: 0 },
        uTime: { value: 0 },
        uCoverage: { value: 0.54 },
        uStarStrength: { value: 0.85 },
        uSunSize: { value: 1.0 },
      },
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.name = 'az_night_sky_dome';
    scene.add(this.mesh);
  }

  public getFlashIntensity(): number {
    return this.flash;
  }

  public setBiomePalette(horizonHex: number, moonHex: number, coverage: number): void {
    this.mat.uniforms.uHorizon.value.setHex(horizonHex);
    this.mat.uniforms.uMoonColor.value.setHex(moonHex);
    this.mat.uniforms.uCoverage.value = coverage;
  }

  public applyWeatherPreset(preset: WeatherPreset): void {
    this.mat.uniforms.uZenith.value.setHex(preset.skyZenith);
    this.mat.uniforms.uMidSky.value.setHex(preset.skyMid);
    this.mat.uniforms.uHorizon.value.setHex(preset.skyHorizon);
    this.mat.uniforms.uMoonColor.value.setHex(preset.moonColor);
    this.mat.uniforms.uMoonDir.value.set(preset.moonDir[0], preset.moonDir[1], preset.moonDir[2]).normalize();
    this.mat.uniforms.uCoverage.value = preset.cloudCoverage;
    this.mat.uniforms.uStarStrength.value = preset.starStrength;
    this.mat.uniforms.uSunSize.value = preset.sunSize;
  }

  public consumeFlashTrigger(): boolean {
    if (!this.flashTriggered) return false;
    this.flashTriggered = false;
    return true;
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.mat.uniforms.uTime.value = this.elapsed;

    this.nextFlashTimer -= dt;
    if (this.nextFlashTimer <= 0) {
      this.flash = 0.45 + Math.random() * 0.4;
      this.flashTriggered = true;
      this.nextFlashTimer = 22 + Math.random() * 18;
      const az = (Math.random() - 0.5) * Math.PI * 1.4;
      this.mat.uniforms.uFlashDir.value
        .set(Math.sin(az) * 0.85, 0.28 + Math.random() * 0.22, -Math.cos(az) * 0.85)
        .normalize();
    }

    if (this.flash > 0.001) {
      this.flash = Math.max(0, this.flash * Math.exp(-dt * 3.8) - dt * 0.05);
    } else {
      this.flash = 0;
    }
    this.mat.uniforms.uFlash.value = this.flash;
  }

  public dispose(): void {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}
