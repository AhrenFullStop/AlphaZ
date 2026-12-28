import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`;

// Inspired by ethanplusai/zombies/src/render/sky.js:
// Drifting moonlit cloud deck, silver moon disc + halo, warm sodium town horizon glow,
// and occasional distant sheet-lightning pulse across the valley.
const SKY_FRAG = /* glsl */ `
  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  uniform vec3 uHorizon;
  uniform vec3 uGlowDir;
  uniform vec3 uFlashDir;
  uniform float uFlash;
  uniform float uTime;
  uniform float uCoverage;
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
    float halo = pow(cosM, 140.0) * 1.45 + pow(cosM, 20.0) * 0.42 + pow(cosM, 5.0) * 0.10;

    // Vivid moonlit slate-indigo night sky behind clouds
    vec3 sky = mix(vec3(0.06, 0.10, 0.17), vec3(0.02, 0.04, 0.085), pow(h, 0.48));
    sky += uMoonColor * (pow(cosM, 280.0) * 0.65 + pow(cosM, 10.0) * 0.045);
    sky += uMoonColor * 1.9 * smoothstep(0.9988, 0.99945, cosM);

    // Subtle crisp stars in cloud gaps
    if (h > 0.08) {
      vec2 sg = floor(d.xz / (h + 0.12) * 110.0);
      float st = hash21(sg);
      if (st > 0.9945) {
        sky += vec3(0.75, 0.84, 1.0) * (1.0 - alpha) * smoothstep(0.08, 0.35, h) * 0.42;
      }
    }

    float through = exp(-cover * cover * 3.8);
    vec3 cloud = uMoonColor * (halo * through * 1.15 + 0.095 * (1.0 - 0.58 * shade) + 0.04 * through);

    // Distant warm sodium glow from valley towns on cloud undersides
    vec3 sodium = vec3(1.0, 0.49, 0.16);
    float town = 0.5 + 0.5 * pow(max(dot(normalize(d.xz + 1e-5), normalize(uGlowDir.xz)), 0.0), 2.0);
    cloud += sodium * 0.14 * exp(-h * 4.2) * town * (0.45 + 0.55 * cover);

    // Distant sheet lightning cell
    float cell = smoothstep(0.32, 0.72, fbmLow(uv * 0.7 + 31.7));
    float lobe = max(dot(d, uFlashDir), 0.0);
    lobe = pow(lobe, 4.0) * (0.35 + 0.65 * lobe * lobe);
    vec3 bolt = vec3(0.72, 0.85, 1.0) * uFlash * (0.04 + 1.15 * lobe * (0.25 + 0.75 * cell));
    cloud += bolt * (0.35 + 0.65 * exp(-cover * cover * 1.7));
    sky += bolt * 0.12;

    vec3 col = mix(sky, cloud, alpha);
    vec3 horizon = uHorizon + bolt * 0.22;
    col = mix(col, horizon, exp(-h * 11.0));
    col = mix(col, horizon * 0.45, smoothstep(0.0, -0.14, d.y));
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

/**
 * Procedural atmospheric night skybox always rendered on the far plane.
 * Features drifting moonlit clouds, moon disc + halo, valley sodium horizon glow,
 * and occasional distant sheet-lightning pulses.
 */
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
        uHorizon: { value: new THREE.Color(0x162438) },
        uGlowDir: { value: new THREE.Vector3(0.55, 0.08, -0.82).normalize() },
        uFlashDir: { value: new THREE.Vector3(0.4, 0.35, -0.85).normalize() },
        uFlash: { value: 0 },
        uTime: { value: 0 },
        uCoverage: { value: 0.54 },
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
      this.flash = 0.55 + Math.random() * 0.45;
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
