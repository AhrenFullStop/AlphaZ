import * as THREE from 'three';

export type RenderStyleId =
  | 'none'
  | 'graphic_noir'
  | 'painterly'
  | 'pulp_cel'
  | 'analog_tape'
  | 'crimson_dusk';

export interface RenderStyleMeta {
  id: RenderStyleId;
  name: string;
  tagline: string;
}

export const RENDER_STYLES: RenderStyleMeta[] = [
  {
    id: 'graphic_noir',
    name: 'Graphic Noir',
    tagline: 'Comic ink edges, diagonal crosshatch shadows, charcoal parchment world with selective ember & crimson pop',
  },
  {
    id: 'painterly',
    name: 'Painterly Gouache',
    tagline: 'Kuwahara oil-brush smoothing, umber silhouette lines, warm ochre vs deep indigo concept-art split tone',
  },
  {
    id: 'pulp_cel',
    name: 'Pulp Sunset Cel',
    tagline: '4-band graphic cel lighting ramp, razor ink outlines, sunlit terracotta highlights & deep teal shadows',
  },
  {
    id: 'analog_tape',
    name: '1998 Bodycam Tape',
    tagline: 'Gritty survival-horror camcorder: subtle lens warp, Bayer shadow dither, chromatic edge fringe & olive-amber grain',
  },
  {
    id: 'crimson_dusk',
    name: 'Bleach-Bypass Western',
    tagline: '28 Days Later / Sicario silver-retention micro-contrast, smoky amber dusk haze & hot sodium light streaks',
  },
];

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform int uMode;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 acesFilm(vec3 x) {
  x *= 1.05;
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 toSrgb(vec3 lin) {
  return pow(acesFilm(max(lin, vec3(0.0))), vec3(1.0 / 2.2));
}

vec3 sampleLin(vec2 uv) {
  return texture2D(tColor, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
}

vec3 sampleSrgb(vec2 uv) {
  return toSrgb(sampleLin(uv));
}

float linearDepth(vec2 uv) {
  float z = texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).x;
  float ndc = z * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, (uFar + uNear - ndc * (uFar - uNear)));
}

// Sobel edge detector combining linearized depth + color luminance
float edgeFactor(vec2 uv, float pxRadius) {
  vec2 tx = pxRadius / uRes;
  float dC = linearDepth(uv);
  float dL = linearDepth(uv + vec2(-tx.x, 0.0));
  float dR = linearDepth(uv + vec2( tx.x, 0.0));
  float dU = linearDepth(uv + vec2(0.0,  tx.y));
  float dD = linearDepth(uv + vec2(0.0, -tx.y));

  // Relative depth jump (ignore distant sky past 145m)
  float dEdge = (abs(dL - dR) + abs(dU - dD)) / max(1.0, dC * 0.24);
  dEdge *= (1.0 - smoothstep(70.0, 145.0, dC));

  float lL = sqrt(max(0.0, luma(sampleLin(uv + vec2(-tx.x, 0.0)))));
  float lR = sqrt(max(0.0, luma(sampleLin(uv + vec2( tx.x, 0.0)))));
  float lU = sqrt(max(0.0, luma(sampleLin(uv + vec2(0.0,  tx.y)))));
  float lD = sqrt(max(0.0, luma(sampleLin(uv + vec2(0.0, -tx.y)))));
  float lEdge = (abs(lL - lR) + abs(lU - lD)) * 1.25;

  return clamp(smoothstep(0.24, 0.88, dEdge) * 0.95 + smoothstep(0.22, 0.65, lEdge) * 0.40, 0.0, 1.0);
}

// Fast 4-quadrant Kuwahara painterly brushstroke filter (2x2 per quadrant in linear space, 16 taps)
vec3 kuwahara(vec2 uv, float radius) {
  vec2 tx = radius / uRes;
  vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
  vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);

  vec3 c;
  // Q0: (-1..0, -1..0)
  c = sampleLin(uv + vec2(-1.5, -1.5) * tx); m0 += c; s0 += c * c;
  c = sampleLin(uv + vec2(-0.5, -1.5) * tx); m0 += c; s0 += c * c;
  c = sampleLin(uv + vec2(-1.5, -0.5) * tx); m0 += c; s0 += c * c;
  c = sampleLin(uv + vec2(-0.5, -0.5) * tx); m0 += c; s0 += c * c;

  // Q1: (0..1, -1..0)
  c = sampleLin(uv + vec2( 0.5, -1.5) * tx); m1 += c; s1 += c * c;
  c = sampleLin(uv + vec2( 1.5, -1.5) * tx); m1 += c; s1 += c * c;
  c = sampleLin(uv + vec2( 0.5, -0.5) * tx); m1 += c; s1 += c * c;
  c = sampleLin(uv + vec2( 1.5, -0.5) * tx); m1 += c; s1 += c * c;

  // Q2: (-1..0, 0..1)
  c = sampleLin(uv + vec2(-1.5,  0.5) * tx); m2 += c; s2 += c * c;
  c = sampleLin(uv + vec2(-0.5,  0.5) * tx); m2 += c; s2 += c * c;
  c = sampleLin(uv + vec2(-1.5,  1.5) * tx); m2 += c; s2 += c * c;
  c = sampleLin(uv + vec2(-0.5,  1.5) * tx); m2 += c; s2 += c * c;

  // Q3: (0..1, 0..1)
  c = sampleLin(uv + vec2( 0.5,  0.5) * tx); m3 += c; s3 += c * c;
  c = sampleLin(uv + vec2( 1.5,  0.5) * tx); m3 += c; s3 += c * c;
  c = sampleLin(uv + vec2( 0.5,  1.5) * tx); m3 += c; s3 += c * c;
  c = sampleLin(uv + vec2( 1.5,  1.5) * tx); m3 += c; s3 += c * c;

  m0 *= 0.25; s0 = abs(s0 * 0.25 - m0 * m0); float v0 = s0.r + s0.g + s0.b;
  m1 *= 0.25; s1 = abs(s1 * 0.25 - m1 * m1); float v1 = s1.r + s1.g + s1.b;
  m2 *= 0.25; s2 = abs(s2 * 0.25 - m2 * m2); float v2 = s2.r + s2.g + s2.b;
  m3 *= 0.25; s3 = abs(s3 * 0.25 - m3 * m3); float v3 = s3.r + s3.g + s3.b;

  vec3 best = m0; float minV = v0;
  if (v1 < minV) { minV = v1; best = m1; }
  if (v2 < minV) { minV = v2; best = m2; }
  if (v3 < minV) { minV = v3; best = m3; }
  return toSrgb(best);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float bayer4(vec2 px) {
  vec2 p = mod(floor(px), 4.0);
  int x = int(p.x);
  int y = int(p.y);
  int idx = y * 4 + x;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

void main() {
  vec2 uv = vUv;
  vec2 px = uv * uRes;
  vec3 base = sampleSrgb(uv);
  float dist = linearDepth(uv);
  vec3 col = base;

  // =========================================================================
  // 1: GRAPHIC NOIR — Comic Ink, Crosshatch Shadows & Selective Crimson/Ember
  // =========================================================================
  if (uMode == 1) {
    vec3 painted = mix(base, kuwahara(uv, 0.85), 0.32);
    float y = luma(painted);
    // Preserve vivid crimson (propane/C4/blood/beacons), warm rust/ember fire, and cool cyan (pulse/tech)
    float crimsonAccent = smoothstep(0.09, 0.28, painted.r - max(painted.g * 0.82, painted.b * 0.88));
    float emberAccent = smoothstep(0.11, 0.34, (painted.r * 0.7 + painted.g * 0.3) - painted.b * 1.15);
    float coolAccent = smoothstep(0.10, 0.30, painted.b - painted.r * 1.12);
    float accent = clamp(max(crimsonAccent * 1.15, max(emberAccent * 0.78, coolAccent * 0.85)), 0.0, 1.0);

    // Warm charcoal-to-newsprint parchment ramp
    vec3 noirInk = vec3(0.045, 0.048, 0.056);
    vec3 noirMid = vec3(0.35, 0.34, 0.31);
    vec3 noirPaper = vec3(0.93, 0.89, 0.81);
    vec3 mono = y < 0.44
      ? mix(noirInk, noirMid, smoothstep(0.05, 0.44, y))
      : mix(noirMid, noirPaper, smoothstep(0.44, 0.89, y));

    vec3 vivid = pow(max(painted, vec3(0.0)), vec3(0.90)) * vec3(1.22, 0.98, 0.94);
    col = mix(mix(mono, painted, 0.20), vivid, accent * 0.92);

    // Diagonal pen crosshatch in shadows (45 deg & -45 deg in deep shadow, clean sky)
    float worldMask = 1.0 - smoothstep(58.0, 120.0, dist);
    float h1 = sin((px.x + px.y) * 1.25);
    float h2 = sin((px.x - px.y) * 1.25);
    float shade1 = (1.0 - smoothstep(0.12, 0.38, y)) * smoothstep(0.45, 0.72, h1);
    float shade2 = (1.0 - smoothstep(0.04, 0.20, y)) * smoothstep(0.45, 0.72, h2);
    col *= 1.0 - (shade1 * 0.36 + shade2 * 0.28) * worldMask;

    // Bold comic ink contour lines (crisp on buildings, windows, characters & weapons)
    float e = edgeFactor(uv, 1.25) * (0.25 + 0.75 * worldMask);
    col = mix(col, vec3(0.025, 0.026, 0.032), e * 0.92);

    // Subtle newsprint paper grain
    col += (hash12(floor(px * 0.5)) - 0.5) * 0.024;
  }

  // =========================================================================
  // 2: PAINTERLY GOUACHE — Kuwahara Oil Strokes + Warm Ochre / Deep Indigo
  // =========================================================================
  else if (uMode == 2) {
    vec3 paint = kuwahara(uv, 1.15);
    // Keep foreground crispest, push distant background more painterly
    float paintBlend = mix(0.68, 0.96, smoothstep(4.0, 26.0, dist));
    col = mix(base, paint, paintBlend);

    // Rich Dishonored / Disco Elysium split-tone: indigo-teal shadows, warm golden-ochre highlights
    float y = luma(col);
    vec3 shadowTint = vec3(0.10, 0.16, 0.26);
    vec3 hiTint = vec3(1.12, 0.98, 0.80);
    col = mix(col * (0.78 + shadowTint * 1.15), col * hiTint, smoothstep(0.18, 0.78, y));

    // Boost artistic saturation slightly & add atmospheric golden horizon haze
    float lum2 = luma(col);
    col = mix(vec3(lum2), col, 1.28);
    float skyHaze = smoothstep(22.0, 95.0, dist) * (1.0 - smoothstep(140.0, 220.0, dist));
    col = mix(col, vec3(0.64, 0.56, 0.48), skyHaze * 0.26);

    // Soft dark umber sketch outlines (not pure black)
    float e = edgeFactor(uv, 1.05);
    col = mix(col, vec3(0.09, 0.07, 0.06), e * 0.62);

    // Subtle canvas weave
    float weave = sin(px.x * 1.7) * sin(px.y * 1.7) * 0.014;
    col += weave;
  }

  // =========================================================================
  // 3: PULP SUNSET CEL — Bold 4-Band Quantized Lighting + Terracotta / Teal
  // =========================================================================
  else if (uMode == 3) {
    vec3 sm = kuwahara(uv, 0.8);
    float y = luma(sm);
    vec3 chroma = sm / max(0.001, y);

    // Smooth-stepped 4-band cel luminance ramp (crisp graphic poster aesthetic)
    float q = 0.08
      + 0.22 * smoothstep(0.14, 0.19, y)
      + 0.28 * smoothstep(0.36, 0.42, y)
      + 0.34 * smoothstep(0.64, 0.71, y);
    col = chroma * q;

    // Spaghetti-apocalypse palette push: deep teal-plum shadows, bleached terracotta-gold lights
    vec3 deepTeal = vec3(0.07, 0.16, 0.20);
    vec3 sunGold = vec3(1.16, 0.94, 0.72);
    col = mix(mix(col, deepTeal, 0.42), col * sunGold, smoothstep(0.22, 0.72, y));
    float l2 = luma(col);
    col = mix(vec3(l2), col, 1.32);

    // Crisp graphic ink lines
    float e = edgeFactor(uv, 1.3);
    col = mix(col, vec3(0.04, 0.03, 0.04), e * 0.94);
  }

  // =========================================================================
  // 4: 1998 BODYCAM TAPE — Camcorder Warp, Edge Fringe, Dither & Bio-Olive
  // =========================================================================
  else if (uMode == 4) {
    // Subtle wide-angle bodycam barrel distortion
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    vec2 dUv = centered * (1.0 + 0.14 * r2) + 0.5;

    // Chromatic aberration stronger near frame edges
    vec2 ca = centered * (0.0045 + r2 * 0.012);
    float cr = sampleSrgb(dUv + ca).r;
    float cg = sampleSrgb(dUv).g;
    float cb = sampleSrgb(dUv - ca).b;
    col = vec3(cr, cg, cb);

    // Crush shadows + sickly bio-tape olive/cyan midtones + hot amber highlights
    float y = luma(col);
    col = pow(max(col, vec3(0.0)), vec3(1.18));
    col = mix(vec3(y) * vec3(0.84, 0.96, 0.86), col * vec3(0.95, 1.04, 0.88), 0.62);

    // 4x4 Bayer ordered dither quantization in low light (classic PS1/Signalis feel)
    float b = (bayer4(px * 0.5) - 0.5) * 0.075;
    float levels = 14.0;
    col = floor(clamp(col + b, 0.0, 1.0) * levels + 0.5) / levels;

    // Subtle analog scanlines + film grain + bodycam vignette
    float scan = 1.0 - 0.065 * (0.5 + 0.5 * sin(px.y * 3.14159));
    float grain = (hash12(px + vec2(fract(uTime * 17.0) * 100.0)) - 0.5) * 0.06;
    float vig = smoothstep(0.92, 0.24, length(centered * vec2(1.2, 1.0)));
    col = (col * scan + grain) * (0.42 + 0.58 * vig);
  }

  // =========================================================================
  // 5: BLEACH-BYPASS WESTERN — Silver Retention, Micro-Contrast & Smoky Dusk
  // =========================================================================
  else if (uMode == 5) {
    // Unsharp mask for gritty tactile micro-contrast (28 Days Later / Sicario)
    vec2 tx = 1.4 / uRes;
    vec3 blur = (
      sampleSrgb(uv + vec2( tx.x, 0.0)) +
      sampleSrgb(uv + vec2(-tx.x, 0.0)) +
      sampleSrgb(uv + vec2(0.0,  tx.y)) +
      sampleSrgb(uv + vec2(0.0, -tx.y))
    ) * 0.25;
    vec3 sharp = clamp(base + (base - blur) * 0.65, 0.0, 1.4);

    // Bleach-bypass overlay blend with high-contrast monochrome silver layer
    float y = luma(sharp);
    vec3 silver = vec3(smoothstep(0.05, 0.92, y));
    vec3 overlay = mix(
      2.0 * sharp * silver,
      1.0 - 2.0 * (1.0 - sharp) * (1.0 - silver),
      step(0.5, y)
    );
    col = mix(sharp, overlay, 0.52);

    // Smoky burnt-amber / desaturated steel neo-western grade
    col = mix(vec3(luma(col)), col, 0.72);
    col *= vec3(1.08, 0.97, 0.87);

    // Horizontal warm anamorphic flare streak on bright campfire/floodlight highlights
    vec3 flare = vec3(0.0);
    for (int i = -3; i <= 3; i++) {
      vec3 s = sampleSrgb(uv + vec2(float(i) * 5.0 / uRes.x, 0.0));
      flare += max(s - vec3(0.78), vec3(0.0));
    }
    col += (flare / 7.0) * vec3(1.35, 0.68, 0.26) * 0.72;

    // Subtle cinematic edge vignette + fine 35mm grain
    vec2 c2 = uv - 0.5;
    float vig = smoothstep(0.95, 0.28, length(c2 * vec2(1.1, 1.0)));
    col = col * (0.62 + 0.38 * vig) + (hash12(px + uTime) - 0.5) * 0.025;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const MODE_NUM: Record<RenderStyleId, number> = {
  none: 0,
  graphic_noir: 1,
  painterly: 2,
  pulp_cel: 3,
  analog_tape: 4,
  crimson_dusk: 5,
};

/**
 * Single-pass WebGL2 depth-aware stylized post-processing pipeline.
 * Runs in 1 fullscreen triangle draw call so mobile stays smooth while transforming
 * real Rocketbox + Poly Haven PBR renders into an unmistakable Alpha Z art style.
 */
export class StylizedPostFX {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly quadScene: THREE.Scene;
  private readonly quadCam: THREE.OrthographicCamera;
  private readonly mat: THREE.ShaderMaterial;
  private style: RenderStyleId = 'graphic_noir';
  private time = 0;

  constructor(width: number, height: number, pixelRatio = 1) {
    const rw = Math.max(2, Math.floor(width * pixelRatio));
    const rh = Math.max(2, Math.floor(height * pixelRatio));
    const depthTex = new THREE.DepthTexture(rw, rh);
    depthTex.type = THREE.UnsignedIntType;

    this.target = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: depthTex,
    });

    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uRes: { value: new THREE.Vector2(rw, rh) },
        uTime: { value: 0 },
        uNear: { value: 0.08 },
        uFar: { value: 300 },
        uMode: { value: MODE_NUM.graphic_noir },
      },
    });

    const geo = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(mesh);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  public getStyle(): RenderStyleId {
    return this.style;
  }

  public setStyle(style: RenderStyleId): void {
    this.style = style;
    this.mat.uniforms.uMode.value = MODE_NUM[style] ?? 0;
  }

  public resize(width: number, height: number, pixelRatio = 1): void {
    const rw = Math.max(2, Math.floor(width * pixelRatio));
    const rh = Math.max(2, Math.floor(height * pixelRatio));
    this.target.setSize(rw, rh);
    this.mat.uniforms.uRes.value.set(rw, rh);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    dt: number
  ): void {
    if (this.style === 'none') {
      renderer.render(scene, camera);
      return;
    }
    this.time += dt;
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uNear.value = camera.near;
    this.mat.uniforms.uFar.value = camera.far;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    renderer.setRenderTarget(prevTarget);
    renderer.render(this.quadScene, this.quadCam);
  }

  public dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.mat.dispose();
  }
}
