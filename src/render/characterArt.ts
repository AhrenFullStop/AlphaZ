import * as THREE from 'three';
import type { HumanArchetype, WeaponId, ZombieClass } from '../types';
import type { AnimatedRig, RigAnimState } from './models';
import { createToonGradientMap } from './textures';

// ============================================================================
// ALPHA Z 9.0 — CEL-SHADED GRAPHIC-NOVEL CHARACTER ART & 3D COSMETICS
// Bold 4-band MeshToonMaterial, crisp comic ink outlines, cross-hatch seams,
// asymmetric Hero silhouettes, plus Riot Heavy & Comms Officer archetypes!
// ============================================================================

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

const outlineCache = new Map<string, THREE.ShaderMaterial>();
function getInkOutlineMat(thickness = 0.0095, colorHex = 0x0b1019): THREE.ShaderMaterial {
  const key = `${thickness.toFixed(4)}_${colorHex}`;
  let m = outlineCache.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      vertexShader: OUTLINE_VERT,
      fragmentShader: OUTLINE_FRAG,
      uniforms: {
        uThickness: { value: thickness },
        uColor: { value: new THREE.Color(colorHex) },
      },
      side: THREE.BackSide,
      depthWrite: true,
    });
    outlineCache.set(key, m);
  }
  return m;
}

function addInkOutlines(root: THREE.Object3D, thickness = 0.0095): void {
  const effThick = Math.min(thickness, 0.0095);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      obj.name !== '__no_outline__' &&
      obj.name !== '__hp_bar__' &&
      !obj.userData.noOutline
    ) {
      meshes.push(obj);
    }
  });
  for (const m of meshes) {
    const shell = new THREE.Mesh(m.geometry, getInkOutlineMat(effThick));
    shell.name = '__no_outline__';
    shell.castShadow = false;
    shell.receiveShadow = false;
    m.add(shell);
  }
}

function enableCharShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      obj.name !== '__no_outline__' &&
      obj.name !== '__hp_bar__' &&
      !obj.userData.noShadow
    ) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

// ----------------------------------------------------------------------------
// CACHED PROCEDURAL PSX-GRIT CANVAS TEXTURES (128x128 crisp tactile grain)
// ----------------------------------------------------------------------------
const texCache = new Map<string, THREE.CanvasTexture>();

function makePsxTexture(
  key: string,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void
): THREE.CanvasTexture {
  const existing = texCache.get(key);
  if (existing) return existing;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  // Subtle comic cross-hatch ink strokes for illustrated graphic-novel depth
  ctx.save();
  ctx.strokeStyle = 'rgba(10, 14, 22, 0.14)';
  ctx.lineWidth = 1.4;
  for (let i = -size; i < size * 2; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size * 0.18, size);
    ctx.stroke();
  }
  ctx.restore();
  // Soft painterly brush/grain finish (eliminates blocky pixelation!)
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  let seed = 1337;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = ((seed >>> 24) / 255 - 0.5) * 11;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

function getFabricTex(key: string, base: string, accent: string, style: 'camo' | 'plaid' | 'hoodie' | 'hazmat' | 'scrubs' | 'riot' | 'bio' | 'trench'): THREE.CanvasTexture {
  return makePsxTexture(`fab_${key}`, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    if (style === 'camo') {
      ctx.fillStyle = accent;
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 37) % s, (i * 53) % s, 16 + (i % 9), 9 + (i % 7), i * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1f281c';
      for (let i = 0; i < 10; i++) {
        ctx.fillRect((i * 29 + 11) % s, (i * 43 + 7) % s, 14, 7);
      }
    } else if (style === 'plaid') {
      ctx.fillStyle = accent;
      for (let x = 0; x < s; x += 24) ctx.fillRect(x, 0, 6, s);
      for (let y = 0; y < s; y += 24) ctx.fillRect(0, y, s, 6);
      ctx.fillStyle = 'rgba(15,18,24,0.38)';
      for (let x = 12; x < s; x += 24) ctx.fillRect(x, 0, 3, s);
      for (let y = 12; y < s; y += 24) ctx.fillRect(0, y, s, 3);
    } else if (style === 'hoodie') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      for (let y = 14; y < s; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y + 6);
        ctx.stroke();
      }
      // Torn grime & dried blood stains
      ctx.fillStyle = 'rgba(72,22,22,0.48)';
      ctx.beginPath();
      ctx.arc(36, 78, 18, 0, Math.PI * 2);
      ctx.arc(90, 42, 13, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'scrubs') {
      // Torn stained hospital gown/scrubs with bandages
      ctx.fillStyle = accent;
      for (let y = 0; y < s; y += 16) ctx.fillRect(0, y, s, 3);
      ctx.fillStyle = 'rgba(92,16,20,0.65)';
      ctx.beginPath();
      ctx.ellipse(54, 88, 28, 18, 0.2, 0, Math.PI * 2);
      ctx.ellipse(92, 64, 15, 22, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'hazmat') {
      ctx.fillStyle = accent;
      for (let i = -s; i < s * 2; i += 28) {
        ctx.beginPath();
        ctx.moveTo(i, 92);
        ctx.lineTo(i + 12, 92);
        ctx.lineTo(i - 4, 114);
        ctx.lineTo(i - 16, 114);
        ctx.closePath();
        ctx.fill();
      }
    } else if (style === 'riot') {
      // Heavy Kevlar padding panels + scuff marks
      ctx.strokeStyle = '#141920';
      ctx.lineWidth = 4;
      for (let y = 16; y < s; y += 28) {
        ctx.strokeRect(8, y, s - 16, 20);
      }
      ctx.fillStyle = accent;
      ctx.fillRect(0, 52, s, 10);
      ctx.fillStyle = 'rgba(180,190,200,0.28)';
      ctx.fillRect(18, 24, 34, 4);
      ctx.fillRect(72, 82, 28, 3);
    } else if (style === 'bio') {
      // Mutated crimson veins & blistered skin
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo((i * 23) % s, 0);
        ctx.quadraticCurveTo((i * 41) % s, s * 0.5, (i * 19 + 40) % s, s);
        ctx.stroke();
      }
      ctx.fillStyle = '#fca5a5';
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc((i * 31 + 14) % s, (i * 47 + 19) % s, 5 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style === 'trench') {
      // Tailored coat seams + brass buttons
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0);
      ctx.lineTo(s * 0.5, s);
      ctx.stroke();
      ctx.fillStyle = '#eab308';
      for (let y = 26; y <= 98; y += 24) {
        ctx.beginPath();
        ctx.arc(s * 0.43, y, 3.2, 0, Math.PI * 2);
        ctx.arc(s * 0.57, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function getSkinTex(key: string, base: string, scarColor: string, isZombie: boolean): THREE.CanvasTexture {
  return makePsxTexture(`skin_${key}`, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    if (isZombie) {
      // Bruised mottled undead skin + stitched scars + grime
      ctx.fillStyle = 'rgba(42,32,52,0.34)';
      ctx.beginPath();
      ctx.ellipse(32, 42, 22, 16, 0.3, 0, Math.PI * 2);
      ctx.ellipse(94, 86, 24, 18, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = scarColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(24, 62);
      ctx.lineTo(68, 76);
      ctx.stroke();
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 2;
      for (let t = 0.15; t <= 0.85; t += 0.17) {
        const px = 24 + 44 * t;
        const py = 62 + 14 * t;
        ctx.beginPath();
        ctx.moveTo(px - 3, py - 5);
        ctx.lineTo(px + 3, py + 5);
        ctx.stroke();
      }
    } else {
      // Warm skin with subtle cheek & brow tonal depth
      ctx.fillStyle = 'rgba(140,82,62,0.22)';
      ctx.fillRect(0, s * 0.62, s, s * 0.38);
      ctx.fillStyle = scarColor;
      ctx.fillRect(0, s * 0.72, s, s * 0.12);
    }
  });
}

export function warmupCharacterArtTextures(): void {
  getSkinTex('z_hound', '#889a84', '#5b1e24', true);
  getSkinTex('z_vent', '#7e9399', '#6e1922', true);
  getSkinTex('z_twitch', '#857f9a', '#4c1d95', true);
  getSkinTex('z_brute', '#949888', '#7c2d12', true);
  getSkinTex('z_boomer', '#9e6262', '#dc2626', true);
  getSkinTex('h_warm', '#dfa985', 'rgba(72,48,36,0.28)', false);
  getFabricTex('guard_bdu', '#44533c', '#2d3927', 'camo');
  getFabricTex('hound_hood', '#4f5d47', '#323d2d', 'hoodie');
  getFabricTex('vent_scrubs', '#3c6e78', '#254a52', 'scrubs');
  getFabricTex('twitch_poncho', '#2c2542', '#4c3e75', 'hoodie');
  getFabricTex('brute_riot', '#2c333f', '#f97316', 'riot');
  getFabricTex('boomer_bio', '#7f1d1d', '#ef4444', 'bio');
  getFabricTex('pyro_hazmat', '#eab308', '#18181b', 'hazmat');
  getFabricTex('dale_trench', '#a8966e', '#5c4f33', 'trench');
  getFabricTex('mara_trench', '#1f2937', '#0f172a', 'trench');
  getFabricTex('heavy_armor', '#253140', '#64748b', 'riot');
  getFabricTex('officer_coat', '#3a4a3c', '#d97706', 'trench');
}

let cachedCharBump: THREE.CanvasTexture | null = null;
function getCharBumpTex(): THREE.CanvasTexture {
  if (cachedCharBump) return cachedCharBump;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, 128, 2);
  }
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.ellipse((i * 41) % 128, (i * 29) % 128, 10 + (i % 8), 3 + (i % 4), (i % 6) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  cachedCharBump = t;
  return t;
}

function makeSculptedLimbGeo(rTop: number, rMid: number, rBot: number, len: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(rBot * 0.78, len * 0.03),
    new THREE.Vector2(rBot, len * 0.14),
    new THREE.Vector2(rMid, len * 0.54),
    new THREE.Vector2(rTop, len * 0.86),
    new THREE.Vector2(rTop * 0.82, len * 0.97),
    new THREE.Vector2(0.001, len),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.translate(0, -len, 0);
  geo.computeVertexNormals();
  return geo;
}

function makeSculptedTorsoGeo(topR: number, botR: number, h: number): THREE.LatheGeometry {
  const waistR = botR * 0.88;
  const chestR = topR * 1.08;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(botR * 0.92, h * 0.05),
    new THREE.Vector2(waistR, h * 0.28),
    new THREE.Vector2(chestR * 0.95, h * 0.62),
    new THREE.Vector2(chestR, h * 0.84),
    new THREE.Vector2(topR * 0.78, h * 0.95),
    new THREE.Vector2(topR * 0.42, h),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  return geo;
}

type CharMatExtra = Partial<THREE.MeshToonMaterialParameters> & {
  roughness?: number;
  metalness?: number;
};

function makeCharMat(
  color: number,
  map?: THREE.CanvasTexture,
  extra?: CharMatExtra
): THREE.MeshToonMaterial {
  const toonExtra: THREE.MeshToonMaterialParameters = { ...(extra ?? {}) };
  delete (toonExtra as { roughness?: number }).roughness;
  delete (toonExtra as { metalness?: number }).metalness;
  return new THREE.MeshToonMaterial({
    color,
    map: map ?? null,
    gradientMap: createToonGradientMap(),
    bumpMap: getCharBumpTex(),
    bumpScale: 0.025,
    ...toonExtra,
  });
}

// ----------------------------------------------------------------------------
// SHARED ANATOMICAL RIG HELPERS (Sculpted heads, jaws, limbs, HP bar, highlight)
// ----------------------------------------------------------------------------
interface LimbRig {
  upper: THREE.Group;
  lower: THREE.Group;
}

function buildArticulatedArm(opts: {
  side: 1 | -1;
  x: number;
  y: number;
  upperLen: number;
  lowerLen: number;
  radius: number;
  upperMat: THREE.Material;
  lowerMat: THREE.Material;
  handMat: THREE.Material;
  clawed?: boolean;
}): LimbRig {
  const upper = new THREE.Group();
  upper.position.set(opts.side * opts.x, opts.y, 0);

  const shoulderCap = new THREE.Mesh(
    new THREE.SphereGeometry(opts.radius * 1.24, 16, 12),
    opts.upperMat
  );
  shoulderCap.scale.set(1.05, 1.12, 0.96);
  upper.add(shoulderCap);

  const bicep = new THREE.Mesh(
    makeSculptedLimbGeo(opts.radius * 1.08, opts.radius * 1.14, opts.radius * 0.86, opts.upperLen),
    opts.upperMat
  );
  upper.add(bicep);

  const lower = new THREE.Group();
  lower.position.y = -opts.upperLen;
  upper.add(lower);

  const elbow = new THREE.Mesh(new THREE.SphereGeometry(opts.radius * 0.9, 14, 10), opts.lowerMat);
  lower.add(elbow);

  const forearm = new THREE.Mesh(
    makeSculptedLimbGeo(opts.radius * 0.96, opts.radius * 0.88, opts.radius * 0.68, opts.lowerLen),
    opts.lowerMat
  );
  lower.add(forearm);

  const hand = new THREE.Mesh(
    new THREE.SphereGeometry(opts.radius * 0.95, 14, 10),
    opts.handMat
  );
  hand.scale.set(0.85, 1.15, 1.15);
  hand.position.set(0, -opts.lowerLen - opts.radius * 0.45, opts.radius * 0.15);
  lower.add(hand);

  if (opts.clawed) {
    const clawMat = makeCharMat(0x1f1919, undefined, { roughness: 0.5 });
    for (let i = -1; i <= 1; i++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(opts.radius * 0.22, opts.radius * 1.55, 5), clawMat);
      claw.rotation.x = Math.PI * 0.88;
      claw.position.set(i * opts.radius * 0.36, -opts.lowerLen - opts.radius * 1.25, opts.radius * 0.38);
      lower.add(claw);
    }
  }

  return { upper, lower };
}

function buildArticulatedLeg(opts: {
  side: 1 | -1;
  x: number;
  y: number;
  thighLen: number;
  shinLen: number;
  radius: number;
  pantsMat: THREE.Material;
  bootMat: THREE.Material;
}): LimbRig {
  const upper = new THREE.Group();
  upper.position.set(opts.side * opts.x, opts.y, 0);

  const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(opts.radius * 1.14, 14, 10), opts.pantsMat);
  upper.add(hipJoint);

  const thigh = new THREE.Mesh(
    makeSculptedLimbGeo(opts.radius * 1.14, opts.radius * 1.18, opts.radius * 0.88, opts.thighLen),
    opts.pantsMat
  );
  upper.add(thigh);

  const lower = new THREE.Group();
  lower.position.y = -opts.thighLen;
  upper.add(lower);

  const knee = new THREE.Mesh(new THREE.SphereGeometry(opts.radius * 0.9, 14, 10), opts.pantsMat);
  lower.add(knee);

  const shin = new THREE.Mesh(
    makeSculptedLimbGeo(opts.radius * 0.92, opts.radius * 0.98, opts.radius * 0.72, opts.shinLen),
    opts.pantsMat
  );
  lower.add(shin);

  const bootCuff = new THREE.Mesh(
    makeSculptedLimbGeo(opts.radius * 0.94, opts.radius * 0.96, opts.radius * 1.04, opts.shinLen * 0.38),
    opts.bootMat
  );
  bootCuff.position.y = -opts.shinLen * 0.64;
  lower.add(bootCuff);

  const foot = new THREE.Mesh(
    new THREE.CapsuleGeometry(opts.radius * 0.68, opts.radius * 1.55, 8, 14),
    opts.bootMat
  );
  foot.rotation.x = Math.PI * 0.5;
  foot.scale.set(1.18, 1.0, 0.78);
  foot.position.set(0, -opts.shinLen - opts.radius * 0.26, opts.radius * 0.56);
  lower.add(foot);

  return { upper, lower };
}

function buildExpressiveHead(opts: {
  skinMat: THREE.Material;
  scale?: number;
  isZombie: boolean;
  eyeHex: number;
  jawOpen?: boolean;
}): { head: THREE.Group; jaw: THREE.Group } {
  const s = opts.scale ?? 1.0;
  const head = new THREE.Group();

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068 * s, 0.088 * s, 0.13 * s, 16),
    opts.skinMat
  );
  neck.position.y = 0.045 * s;
  head.add(neck);

  // Smooth anatomical cranium with organic brow & sculpted cheekbones
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.148 * s, 20, 16), opts.skinMat);
  cranium.scale.set(0.92, 1.10, 1.04);
  cranium.position.set(0, 0.212 * s, 0.005 * s);
  head.add(cranium);

  const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.024 * s, 0.135 * s, 6, 12), opts.skinMat);
  brow.rotation.z = Math.PI * 0.5;
  brow.position.set(0, 0.238 * s, 0.106 * s);
  head.add(brow);

  // Sculpted cheekbones
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.044 * s, 12, 10), opts.skinMat);
    cheek.scale.set(1.0, 0.78, 0.9);
    cheek.position.set(side * 0.072 * s, 0.168 * s, 0.095 * s);
    head.add(cheek);
  }

  // Sculpted nose bridge
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.017 * s, 0.042 * s, 6, 10), opts.skinMat);
  nose.rotation.x = Math.PI * 0.14;
  nose.position.set(0, 0.188 * s, 0.142 * s);
  head.add(nose);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.032 * s, 10, 8);
  const earL = new THREE.Mesh(earGeo, opts.skinMat);
  earL.scale.set(0.45, 1.15, 0.78);
  earL.position.set(0.132 * s, 0.2 * s, -0.01 * s);
  const earR = earL.clone();
  earR.position.x = -0.132 * s;
  head.add(earL, earR);

  // Smooth rounded anatomical jaw & chin
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.126 * s, 0.02 * s);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.082 * s, 16, 12), opts.skinMat);
  chin.scale.set(0.98, 0.68, 1.05);
  chin.position.set(0, -0.018 * s, 0.042 * s);
  jaw.add(chin);
  if (opts.isZombie) {
    // Dark sunken mouth cavity + jagged off-white teeth
    const mouthCav = new THREE.Mesh(
      new THREE.BoxGeometry(0.11 * s, 0.042 * s, 0.05 * s),
      makeCharMat(0x280c10)
    );
    mouthCav.position.set(0, 0.016 * s, 0.082 * s);
    mouthCav.userData.noOutline = true;
    jaw.add(mouthCav);
    const toothMat = makeCharMat(0xe5dec9, undefined, { roughness: 0.45 });
    for (let i = -2; i <= 2; i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.01 * s, 0.026 * s, 4), toothMat);
      tooth.position.set(i * 0.02 * s, 0.015 * s, 0.106 * s);
      tooth.userData.noOutline = true;
      jaw.add(tooth);
    }
    if (opts.jawOpen) {
      jaw.rotation.x = 0.24;
    }
  }
  head.add(jaw);

  // Eyes: Zombies get dark sockets + glowing eerie irises; Humans get crisp expressive eyes + eyebrows
  const socketMat = makeCharMat(0x111318);
  const eyeMat = opts.isZombie
    ? new THREE.MeshBasicMaterial({ color: opts.eyeHex })
    : makeCharMat(opts.eyeHex, undefined, { roughness: 0.2 });

  for (const side of [-1, 1]) {
    if (opts.isZombie) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.033 * s, 7, 6), socketMat);
      socket.scale.set(1.1, 0.85, 0.6);
      socket.position.set(side * 0.052 * s, 0.205 * s, 0.116 * s);
      socket.userData.noOutline = true;
      head.add(socket);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.02 * s, 7, 6), eyeMat);
      iris.position.set(side * 0.052 * s, 0.205 * s, 0.132 * s);
      iris.name = '__no_outline__';
      head.add(iris);
    } else {
      const sclera = new THREE.Mesh(
        new THREE.SphereGeometry(0.022 * s, 7, 6),
        makeCharMat(0xf1f5f9, undefined, { roughness: 0.25 })
      );
      sclera.scale.set(1.15, 0.78, 0.55);
      sclera.position.set(side * 0.05 * s, 0.205 * s, 0.126 * s);
      sclera.userData.noOutline = true;
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.012 * s, 6, 5), eyeMat);
      pupil.position.set(side * 0.05 * s, 0.205 * s, 0.136 * s);
      pupil.userData.noOutline = true;
      const eyebrow = new THREE.Mesh(
        new THREE.BoxGeometry(0.055 * s, 0.014 * s, 0.018 * s),
        makeCharMat(0x281f1a)
      );
      eyebrow.position.set(side * 0.052 * s, 0.235 * s, 0.136 * s);
      eyebrow.rotation.z = side * -0.1;
      eyebrow.userData.noOutline = true;
      head.add(sclera, pupil, eyebrow);
    }
  }

  return { head, jaw };
}

function attachCharHighlight(group: THREE.Group): (colorHex: number | null) => void {
  let ring: THREE.Mesh | null = null;
  let current: number | null = null;
  return (colorHex: number | null) => {
    if (colorHex === current) return;
    current = colorHex;
    if (ring) {
      group.remove(ring);
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
      ring = null;
    }
    if (colorHex === null) return;
    const geo = new THREE.RingGeometry(0.46, 0.62, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ring = new THREE.Mesh(geo, mat);
    ring.name = '__no_outline__';
    ring.position.y = 0.05;
    group.add(ring);
  };
}

function attachCharHealthBar(group: THREE.Group, yHeight: number): (ratio: number, visible: boolean) => void {
  const barGroup = new THREE.Group();
  barGroup.name = 'health_bar';
  barGroup.position.y = yHeight;
  barGroup.visible = false;

  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.095),
    new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  bg.name = '__hp_bar__';
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.055), fillMat);
  fill.name = '__hp_bar__';
  fill.position.z = 0.004;
  barGroup.add(bg, fill);
  group.add(barGroup);

  return (ratio: number, visible: boolean) => {
    barGroup.visible = visible;
    if (!visible) return;
    const r = Math.max(0.01, Math.min(1, ratio));
    fill.scale.x = r;
    fill.position.x = -0.35 * (1 - r);
    if (r > 0.55) fillMat.color.setHex(0x22c55e);
    else if (r > 0.25) fillMat.color.setHex(0xf59e0b);
    else fillMat.color.setHex(0xef4444);
  };
}

function buildGunProps(): { pistol: THREE.Group; shotgun: THREE.Group } {
  const steelMat = makeCharMat(0x1f2630, undefined, { roughness: 0.42, metalness: 0.72 });
  const gripMat = makeCharMat(0x292524, undefined, { roughness: 0.85 });

  const pistol = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.068, 0.24), steelMat);
  pSlide.position.set(0, 0.04, 0.08);
  const pSupp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), steelMat);
  pSupp.rotation.x = Math.PI / 2;
  pSupp.position.set(0, 0.045, 0.26);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.055), gripMat);
  pGrip.rotation.x = 0.22;
  pGrip.position.set(0, -0.025, 0.0);
  pistol.add(pSlide, pSupp, pGrip);
  pistol.visible = false;

  const shotgun = new THREE.Group();
  const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), steelMat);
  sBarrel.rotation.x = Math.PI / 2;
  sBarrel.position.set(0, 0.05, 0.24);
  const sPump = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 8), makeCharMat(0x5c3a21));
  sPump.rotation.x = Math.PI / 2;
  sPump.position.set(0, 0.022, 0.28);
  const sStock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.095, 0.28), makeCharMat(0x5c3a21));
  sStock.position.set(0, 0.01, -0.14);
  shotgun.add(sBarrel, sPump, sStock);
  shotgun.visible = false;

  return { pistol, shotgun };
}

// ============================================================================
// 1. BESPOKE 3D ZOMBIE HERO RIGS + SWAPPABLE 3D COSMETICS
// ============================================================================
function buildHeroCosmeticMeshes(
  zClass: ZombieClass,
  head: THREE.Group,
  torso: THREE.Group,
  leftArm: LimbRig,
  rightArm: LimbRig
): Map<string, THREE.Object3D[]> {
  const map = new Map<string, THREE.Object3D[]>();
  const reg = (id: string, ...objs: THREE.Object3D[]) => {
    for (const o of objs) {
      o.visible = false;
      addInkOutlines(o, 0.011);
      enableCharShadows(o);
    }
    map.set(id, objs);
  };

  const steelMat = makeCharMat(0x475569, undefined, { roughness: 0.4, metalness: 0.78 });
  const goldMat = makeCharMat(0xeab308, undefined, { roughness: 0.35, metalness: 0.72 });
  const darkMat = makeCharMat(0x181c24, undefined, { roughness: 0.72, metalness: 0.3 });

  if (zClass === 'normie') {
    // 1. barbed_crown: Barbed wire halo around skull
    const crown = new THREE.Group();
    const wire = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.014, 6, 16), steelMat);
    wire.rotation.x = Math.PI * 0.46;
    wire.position.set(0, 0.28, 0.01);
    crown.add(wire);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const barb = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.065, 4), steelMat);
      barb.position.set(Math.cos(a) * 0.165, 0.295, Math.sin(a) * 0.165 + 0.01);
      barb.rotation.z = -Math.cos(a) * 0.7;
      barb.rotation.x = Math.sin(a) * 0.7;
      crown.add(barb);
    }
    head.add(crown);
    reg('barbed_crown', crown);

    // 2. dog_collar: Spiked leather & chain collar + dangling leash
    const collarGrp = new THREE.Group();
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.026, 6, 14), makeCharMat(0x7f1d1d));
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.52, 0.02);
    collarGrp.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 5), steelMat);
      sp.position.set(Math.cos(a) * 0.15, 0.52, Math.sin(a) * 0.15 + 0.02);
      sp.rotation.z = -Math.cos(a) * Math.PI * 0.5;
      collarGrp.add(sp);
    }
    torso.add(collarGrp);
    reg('dog_collar', collarGrp);

    // 3. hood_gold: Gold-trimmed raider shoulder pads + glowing crown visor strip
    const goldGrp = new THREE.Group();
    for (const s of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), goldMat);
      pad.scale.set(1.0, 0.55, 1.15);
      pad.position.set(s * 0.25, 0.5, 0);
      goldGrp.add(pad);
    }
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), goldMat);
    chestPlate.position.set(0, 0.38, 0.18);
    goldGrp.add(chestPlate);
    torso.add(goldGrp);
    reg('hood_gold', goldGrp);
  } else if (zClass === 'crawler') {
    // 1. gasmask: Cracked industrial respirator mask on face
    const maskGrp = new THREE.Group();
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.11, 8), darkMat);
    snout.rotation.x = Math.PI * 0.55;
    snout.position.set(0, 0.14, 0.16);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 8), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(s * 0.055, 0.21, 0.145);
      lens.userData.noOutline = true;
      maskGrp.add(lens);
    }
    maskGrp.add(snout);
    head.add(maskGrp);
    reg('gasmask', maskGrp);

    // 2. vent_blades: Jagged scrap wrist blades strapped to both forearms
    const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.085), steelMat);
    bladeL.position.set(0.075, -0.26, 0.04);
    const bladeR = bladeL.clone();
    bladeR.position.x = -0.075;
    leftArm.lower.add(bladeL);
    rightArm.lower.add(bladeR);
    reg('vent_blades', bladeL, bladeR);

    // 3. neon_spines: Bio-luminescent cyan dorsal spikes along Vent's back
    const spines = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.18 - i * 0.02, 5), glowMat);
      spike.rotation.x = -Math.PI * 0.48;
      spike.position.set(0, 0.1 + i * 0.11, -0.17);
      spines.add(spike);
    }
    torso.add(spines);
    reg('neon_spines', spines);
  } else if (zClass === 'skittish') {
    // 1. nvg_goggles: Tri-lens glowing emerald/violet night-vision goggles
    const nvg = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 14), darkMat);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0, 0.21, 0.01);
    const gMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });
    for (const [ox, oy] of [[-0.055, 0.21], [0.055, 0.21], [0, 0.255]]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.085, 8), darkMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(ox, oy, 0.15);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 8), gMat);
      lens.position.set(ox, oy, 0.194);
      lens.userData.noOutline = true;
      nvg.add(tube, lens);
    }
    nvg.add(strap);
    head.add(nvg);
    reg('nvg_goggles', nvg);

    // 2. spark_hood: Twin Tesla copper arc antennas on Twitch's back pack
    const tesla = new THREE.Group();
    const copperMat = makeCharMat(0xb45309, undefined, { roughness: 0.35, metalness: 0.78 });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xe9d5ff });
    for (const s of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.42, 6), copperMat);
      rod.position.set(s * 0.11, 0.58, -0.2);
      rod.rotation.z = s * -0.22;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), sparkMat);
      orb.position.set(s * 0.155, 0.78, -0.2);
      orb.userData.noOutline = true;
      tesla.add(rod, orb);
    }
    torso.add(tesla);
    reg('spark_hood', tesla);

    // 3. copper_crown: Salvaged copper circuit crown + brass shoulder guard
    const crown = new THREE.Group();
    const copperMat2 = makeCharMat(0xd97706, undefined, { roughness: 0.32, metalness: 0.8 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.155, 0.075, 8, 1, true), copperMat2);
    ring.position.set(0, 0.29, 0.01);
    crown.add(ring);
    head.add(crown);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.2), copperMat2);
    pauldron.position.set(0.24, 0.46, 0);
    pauldron.rotation.z = -0.3;
    torso.add(pauldron);
    reg('copper_crown', crown, pauldron);
  } else if (zClass === 'brute') {
    // 1. riot_helm: Cracked tactical riot helmet with lifted polycarbonate shield
    const helm = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), darkMat);
    dome.position.set(0, 0.26, 0);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.205, 0.205, 0.13, 10, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
      new THREE.MeshStandardMaterial({ color: 0xf97316, transparent: true, opacity: 0.55, roughness: 0.15, side: THREE.DoubleSide })
    );
    visor.position.set(0, 0.23, 0.03);
    helm.add(dome, visor);
    head.add(helm);
    reg('riot_helm', helm);

    // 2. steel_chains: Heavy iron chain mantle draped across Bruce's massive chest
    const chains = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 6, 10), steelMat);
      const t = (i / 6) * 2 - 1;
      link.position.set(t * 0.36, 0.58 - Math.cos(t * 1.1) * 0.16, 0.28);
      link.rotation.y = (i % 2) * Math.PI * 0.45;
      chains.add(link);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.07), goldMat);
    lock.position.set(0, 0.38, 0.31);
    chains.add(lock);
    torso.add(chains);
    reg('steel_chains', chains);

    // 3. war_spikes: Brutal welded rebar shoulder spikes + glowing amber furnace chest grate
    const spikes = new THREE.Group();
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.26, 5), steelMat);
        sp.position.set(s * (0.42 + j * 0.04), 0.76 - j * 0.05, (j - 1) * 0.11);
        sp.rotation.z = s * -0.55;
        spikes.add(sp);
      }
    }
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.18, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.6 })
    );
    core.position.set(0, 0.46, 0.32);
    spikes.add(core);
    torso.add(spikes);
    reg('war_spikes', spikes);
  } else if (zClass === 'kamikaze') {
    // 1. hazard_cone: Impaled orange traffic cone jammed onto Boomer's head!
    const cone = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.26), makeCharMat(0xf97316));
    base.position.set(0, 0.31, 0);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), makeCharMat(0xf97316));
    body.position.set(0, 0.48, 0);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.078, 0.07, 8), makeCharMat(0xf8fafc));
    stripe.position.set(0, 0.46, 0);
    cone.rotation.z = 0.22;
    cone.add(base, body, stripe);
    head.add(cone);
    reg('hazard_cone', cone);

    // 2. flare_pack: Triple burning red road-flares strapped across chest
    const flares = new THREE.Group();
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let i = -1; i <= 1; i++) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 7), makeCharMat(0xdc2626));
      stick.position.set(i * 0.11, 0.44, 0.27);
      stick.rotation.z = i * 0.18;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 7, 6), flameMat);
      tip.position.set(i * 0.09, 0.56, 0.27);
      tip.userData.noOutline = true;
      flares.add(stick, tip);
    }
    torso.add(flares);
    reg('flare_pack', flares);

    // 3. molten_core: Exposed glowing magma ribcage + blazing crown vents
    const core = new THREE.Group();
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xef4444,
      emissiveIntensity: 2.0,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), magmaMat);
    orb.position.set(0, 0.34, 0.18);
    core.add(orb);
    for (let i = -1; i <= 1; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 5, 12, Math.PI), makeCharMat(0xe5dec9));
      rib.position.set(0, 0.24 + (i + 1) * 0.09, 0.14);
      rib.rotation.x = Math.PI * 0.5;
      core.add(rib);
    }
    torso.add(core);
    reg('molten_core', core);
  }

  return map;
}

export function createBespokeZombieRig(zClass: ZombieClass, initialCosmetic = 'default'): AnimatedRig {
  if (zClass === 'crawler') {
    return createLeglessVentRig(initialCosmetic);
  }

  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const isBrute = zClass === 'brute';
  const isTwitch = zClass === 'skittish';
  const isBoomer = zClass === 'kamikaze';

  const scale = isBrute ? 1.34 : isTwitch ? 0.88 : isBoomer ? 1.06 : 1.0;

  const skinMap = isBrute
    ? getSkinTex('z_brute', '#949888', '#7c2d12', true)
    : isTwitch
      ? getSkinTex('z_twitch', '#857f9a', '#4c1d95', true)
      : isBoomer
        ? getSkinTex('z_boomer', '#9e6262', '#dc2626', true)
        : getSkinTex('z_hound', '#889a84', '#5b1e24', true);

  const skinMat = makeCharMat(0xffffff, skinMap);
  const eyeHex = isBrute ? 0xf97316 : isTwitch ? 0xc084fc : isBoomer ? 0xff4444 : 0x4ade80;

  const torsoMap = isBrute
    ? getFabricTex('brute_riot', '#2c333f', '#f97316', 'riot')
    : isTwitch
      ? getFabricTex('twitch_poncho', '#2c2542', '#4c3e75', 'hoodie')
      : isBoomer
        ? getFabricTex('boomer_bio', '#7f1d1d', '#ef4444', 'bio')
        : getFabricTex('hound_hood', '#4f5d47', '#323d2d', 'hoodie');

  const torsoMat = makeCharMat(0xffffff, torsoMap, { roughness: isBrute ? 0.65 : 0.88 });
  const pantsMat = makeCharMat(isBrute ? 0x262f3b : isTwitch ? 0x1e1b2e : 0x2d3a4a);
  const bootMat = makeCharMat(0x231d19);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92 * scale;
  root.add(pelvis);

  const hips = new THREE.Mesh(
    new THREE.SphereGeometry((isBrute ? 0.25 : isBoomer ? 0.24 : 0.175) * scale, 10, 8),
    pantsMat
  );
  hips.scale.set(1.12, 0.72, 0.88);
  pelvis.add(hips);

  const torso = new THREE.Group();
  torso.position.y = 0.05 * scale;
  pelvis.add(torso);

  const chestH = (isBrute ? 0.6 : 0.52) * scale;
  const topR = (isBrute ? 0.36 : isBoomer ? 0.3 : isTwitch ? 0.19 : 0.22) * scale;
  const botR = (isBrute ? 0.24 : isBoomer ? 0.28 : 0.165) * scale;
  const ribcage = new THREE.Mesh(
    makeSculptedTorsoGeo(topR, botR, chestH),
    torsoMat
  );
  ribcage.scale.set(1.08, 1.0, isBoomer ? 1.04 : isBrute ? 0.88 : 0.76);
  torso.add(ribcage);

  // Class-specific unmistakable asymmetric anatomical & silhouette gear!
  const pulseMeshes: THREE.Mesh[] = [];
  if (zClass === 'normie') {
    // HOUND: Torn olive hoodie cowl + asymmetric ragged drape + exposed rib gashes
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.18, 9), torsoMat);
    hem.scale.set(1.06, 1, 0.76);
    hem.position.y = -0.02;
    const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.056, 7, 12), torsoMat);
    cowl.rotation.x = Math.PI * 0.52;
    cowl.position.set(0, chestH * 0.98, -0.01);
    const tailDrape = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 6), torsoMat);
    tailDrape.position.set(0.14, chestH * 0.58, -0.14);
    tailDrape.rotation.z = -0.35;
    tailDrape.rotation.x = 0.24;
    const tear = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.04), skinMat);
    tear.position.set(0.04, 0.31, 0.15);
    torso.add(hem, cowl, tailDrape, tear);
  } else if (zClass === 'skittish') {
    // TWITCH: Tattered violet poncho + tri-lens headlamp + glowing hip EMP coil
    const poncho = new THREE.Mesh(new THREE.ConeGeometry(0.39 * scale, 0.58 * scale, 9, 1, true), torsoMat);
    poncho.position.set(0, chestH * 0.44, 0);
    poncho.rotation.z = 0.06;
    torso.add(poncho);

    const empPack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.14), makeCharMat(0x1f2433));
    empPack.position.set(0, 0.3, -0.2);
    const coilMat = new THREE.MeshToonMaterial({
      color: 0xa78bfa,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.7,
      gradientMap: createToonGradientMap(),
    });
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8), coilMat);
    coil.position.set(0, 0.34, -0.28);
    // Asymmetric glowing hip EMP coil
    const hipCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.22, 8), coilMat);
    hipCoil.position.set(0.26, 0.06, 0.06);
    hipCoil.rotation.z = -0.28;
    pulseMeshes.push(coil, hipCoil);
    torso.add(empPack, coil, hipCoil);
  } else if (zClass === 'brute') {
    // BRUCE: Massive hunched trapezius + 1.28x asymmetric riveted left pauldron + steel collar band
    const hunch = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), skinMat);
    hunch.scale.set(1.18, 0.78, 0.94);
    hunch.position.set(0, chestH * 0.94, -0.08);
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.24 * 1.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.68),
      makeCharMat(0x334155)
    );
    pauldron.position.set(-0.48, chestH * 0.9, 0.04);
    pauldron.rotation.z = 0.58;
    // Steel bolt rivets around oversized left pauldron
    const rivetMat = makeCharMat(0xeab308);
    for (let i = 0; i < 4; i++) {
      const riv = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), rivetMat);
      const a = (i / 3 - 0.5) * 1.4;
      riv.position.set(Math.sin(a) * 0.25, 0.12, Math.cos(a) * 0.23);
      pauldron.add(riv);
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.13, 0.54), makeCharMat(0xf97316));
    band.position.set(0, chestH * 0.48, 0);
    torso.add(hunch, pauldron, band);
  } else if (zClass === 'kamikaze') {
    // BOOMER: Swollen belly + extra glowing blistered pustules + asymmetric hazard canisters
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 11, 9), torsoMat);
    belly.scale.set(1.08, 0.94, 1.18);
    belly.position.set(0, 0.26, 0.09);
    torso.add(belly);

    const pustuleMat = new THREE.MeshToonMaterial({
      color: 0xfca5a5,
      emissive: 0xef4444,
      emissiveIntensity: 1.9,
      gradientMap: createToonGradientMap(),
    });
    for (const [px, py, pz, r] of [
      [0.2, 0.4, 0.25, 0.095],
      [-0.18, 0.26, 0.29, 0.105],
      [0.06, 0.17, 0.34, 0.082],
      [-0.24, 0.48, 0.14, 0.088],
      [0.14, 0.52, 0.18, 0.072],
      [-0.04, 0.44, 0.3, 0.068],
    ]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 7), pustuleMat);
      p.position.set(px, py, pz);
      pulseMeshes.push(p);
      torso.add(p);
    }

    const tankMat = makeCharMat(0xdc2626);
    const hazardCapMat = makeCharMat(0xfacc15);
    const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.54, 9), tankMat);
    tankL.position.set(-0.15, 0.4, -0.28);
    tankL.rotation.z = 0.16;
    const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.1, 0.08, 8), hazardCapMat);
    capL.position.set(-0.19, 0.69, -0.28);
    const tankR = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.42, 9), tankMat);
    tankR.position.set(0.16, 0.32, -0.26);
    tankR.rotation.z = -0.2;
    const capR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.08, 0.07, 8), makeCharMat(0x1f2937));
    capR.position.set(0.2, 0.54, -0.26);
    torso.add(tankL, capL, tankR, capR);
  }

  // Head + Jaw
  const { head, jaw } = buildExpressiveHead({
    skinMat,
    scale: isBrute ? 1.16 : isTwitch ? 0.92 : 1.0,
    isZombie: true,
    eyeHex,
    jawOpen: true,
  });
  head.position.set(0, chestH + (isBrute ? 0.02 : 0.03), isBrute ? 0.12 : 0.05);
  torso.add(head);

  // Class head silhouettes
  if (zClass === 'normie') {
    const hoodShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.185, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.66),
      torsoMat
    );
    hoodShell.rotation.x = -0.36;
    hoodShell.position.set(0, 0.2, -0.04);
    head.add(hoodShell);
  } else if (zClass === 'skittish') {
    // Oversized floppy pointed hood + tri-lens headlamp!
    const floppyHood = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.34, 8), torsoMat);
    floppyHood.rotation.x = -0.58;
    floppyHood.position.set(0, 0.28, -0.07);
    const triStrap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.015, 6, 12), makeCharMat(0x1e1b2e));
    triStrap.rotation.x = Math.PI * 0.5;
    triStrap.position.set(0, 0.2, 0.01);
    const lampLensMat = new THREE.MeshBasicMaterial({ color: 0xd8b4fe });
    for (const [lx, ly] of [[-0.05, 0.2], [0.05, 0.2], [0, 0.245]]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.05, 7), lampLensMat);
      lamp.rotation.x = Math.PI * 0.5;
      lamp.position.set(lx, ly, 0.155);
      lamp.userData.noOutline = true;
      head.add(lamp);
    }
    head.add(floppyHood, triStrap);
  } else if (zClass === 'brute') {
    // Heavy bolted iron jaw brace across Bruce's scarred skull
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.085, 0.16), makeCharMat(0x475569));
    brace.position.set(0, 0.095, 0.095);
    head.add(brace);
  }

  // Arms & Legs (Hound has longer predatory claws/reach!)
  const isHound = zClass === 'normie';
  const armR = (isBrute ? 0.125 : isTwitch ? 0.052 : 0.068) * scale;
  const leftArm = buildArticulatedArm({
    side: 1,
    x: (isBrute ? 0.4 : isBoomer ? 0.32 : 0.25) * scale,
    y: chestH * 0.88,
    upperLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.3) * scale,
    lowerLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.28) * scale,
    radius: armR,
    upperMat: torsoMat,
    lowerMat: isBrute ? skinMat : torsoMat,
    handMat: skinMat,
    clawed: true,
  });
  const rightArm = buildArticulatedArm({
    side: -1,
    x: (isBrute ? 0.4 : isBoomer ? 0.32 : 0.25) * scale,
    y: chestH * 0.88,
    upperLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.3) * scale,
    lowerLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.28) * scale,
    radius: armR,
    upperMat: torsoMat,
    lowerMat: isBrute ? skinMat : torsoMat,
    handMat: skinMat,
    clawed: true,
  });
  torso.add(leftArm.upper, rightArm.upper);

  // Twitch holds crooked yellow wire cutters; Bruce wields steel cuffs + massive concrete rebar club on right forearm!
  if (zClass === 'skittish') {
    const cutter = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.05), makeCharMat(0xfacc15));
    cutter.position.set(0, -0.32 * scale, 0.09);
    cutter.rotation.x = 0.8;
    rightArm.lower.add(cutter);
  } else if (zClass === 'brute') {
    const cuffMat = makeCharMat(0x334155);
    const cuffL = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.14, 8), cuffMat);
    cuffL.position.y = -0.3;
    const cuffR = cuffL.clone();
    leftArm.lower.add(cuffL);
    rightArm.lower.add(cuffR);
    // Concrete chunk & bent rebar club strapped to Bruce's right forearm!
    const clubShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 6), makeCharMat(0x52525b));
    clubShaft.position.set(-0.04, -0.44, 0.28);
    clubShaft.rotation.x = Math.PI * 0.56;
    const clubHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), makeCharMat(0x78716c));
    clubHead.position.set(0, 0.34, 0);
    clubHead.scale.set(1.15, 0.88, 1.05);
    clubShaft.add(clubHead);
    rightArm.lower.add(clubShaft);
  }

  const legR = (isBrute ? 0.12 : isTwitch ? 0.062 : 0.078) * scale;
  const leftLeg = buildArticulatedLeg({
    side: 1,
    x: (isBrute ? 0.18 : 0.125) * scale,
    y: -0.04 * scale,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: legR,
    pantsMat,
    bootMat,
  });
  const rightLeg = buildArticulatedLeg({
    side: -1,
    x: (isBrute ? 0.18 : 0.125) * scale,
    y: -0.04 * scale,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: legR,
    pantsMat,
    bootMat,
  });
  pelvis.add(leftLeg.upper, rightLeg.upper);

  addInkOutlines(group, isBrute ? 0.0095 : 0.0085);
  enableCharShadows(group);

  // Register live swappable 3D cosmetics!
  const cosmetics = buildHeroCosmeticMeshes(zClass, head, torso, leftArm, rightArm);
  const setCosmetic = (cosmeticId: string) => {
    for (const [id, objs] of cosmetics) {
      const show = id === cosmeticId;
      for (const o of objs) o.visible = show;
    }
  };
  setCosmetic(initialCosmetic);

  const setHighlighted = attachCharHighlight(group);
  const setHealthBar = attachCharHealthBar(group, (isBrute ? 2.55 : 2.02));
  let phase = Math.random() * Math.PI * 2;

  return {
    group,
    setHighlighted,
    setHealthBar,
    setCosmetic,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      // Pulse glowing pustules / EMP coils
      for (let i = 0; i < pulseMeshes.length; i++) {
        const s = 1 + Math.sin(time * (isBoomer ? 7.5 : 5.5) + i * 1.4) * 0.11;
        pulseMeshes[i].scale.setScalar(s);
      }

      if (state === 'dead') {
        pelvis.position.y += (0.2 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 10);
      const moving = speed > 0.12;
      if (moving) {
        phase += step * (isBrute ? 4.4 + speed * 1.4 : isTwitch ? 7.5 + speed * 2.2 : 6.0 + speed * 1.8);
      }
      const swing = moving ? Math.sin(phase) : 0;
      const baseHunch = isBrute ? 0.3 : isTwitch ? 0.44 : isBoomer ? 0.34 : 0.42;

      pelvis.position.y =
        0.92 * scale -
        (isTwitch ? 0.14 : isHound ? 0.1 : 0) +
        (moving ? Math.abs(Math.cos(phase)) * (isBrute ? 0.08 : 0.055) : Math.sin(time * 2.6) * 0.016);

      torso.rotation.x = baseHunch + (state === 'attack' ? 0.34 : 0);
      torso.rotation.z = moving ? swing * (isBrute ? 0.11 : 0.07) : Math.sin(time * 1.8) * 0.025;
      head.rotation.x = -baseHunch * 0.65;
      head.rotation.y = isTwitch
        ? Math.sin(time * 8.5) * 0.28
        : Math.sin(time * 1.7 + phase * 0.2) * 0.14;
      jaw.rotation.x = 0.2 + (state === 'attack' ? Math.abs(Math.sin(time * 14)) * 0.32 : Math.sin(time * 2.8) * 0.06);

      // Legs
      const stride = isBrute ? 0.56 : isTwitch ? 0.72 : 0.82;
      leftLeg.upper.rotation.x = swing * stride - (isTwitch ? 0.35 : 0);
      rightLeg.upper.rotation.x = -swing * stride - (isTwitch ? 0.35 : 0);
      leftLeg.lower.rotation.x = Math.max(0, -swing) * 0.68 + (isTwitch ? 0.55 : 0.12);
      rightLeg.lower.rotation.x = Math.max(0, swing) * 0.68 + (isTwitch ? 0.55 : 0.12);

      // Arms
      if (state === 'attack') {
        const slash = Math.sin(time * 16) * 0.85;
        leftArm.upper.rotation.x = -1.65 + slash;
        rightArm.upper.rotation.x = -1.65 - slash;
        leftArm.lower.rotation.x = -0.45;
        rightArm.lower.rotation.x = -0.45;
      } else if (isBoomer) {
        // Boomer clutches bloated belly / reaches out frantically
        leftArm.upper.rotation.x = -1.1 + swing * 0.32;
        rightArm.upper.rotation.x = -1.1 - swing * 0.32;
        leftArm.lower.rotation.x = -0.55;
        rightArm.lower.rotation.x = -0.55;
      } else if (isTwitch) {
        // Twitch keeps arms tight and twitchy like a nervous raccoon/saboteur
        leftArm.upper.rotation.x = -0.95 + Math.sin(time * 9) * 0.12;
        rightArm.upper.rotation.x = -1.05 - Math.sin(time * 9) * 0.12;
        leftArm.lower.rotation.x = -1.1;
        rightArm.lower.rotation.x = -1.0;
      } else {
        // Hound & Bruce reach forward hunting
        leftArm.upper.rotation.x = -1.05 - swing * 0.45;
        rightArm.upper.rotation.x = -1.05 + swing * 0.45;
        leftArm.lower.rotation.x = -0.42;
        rightArm.lower.rotation.x = -0.42;
      }
    },
  };
}

/**
 * VENT (Crawler) — Truly LEGLESS dragging torso in torn hospital scrubs!
 * Pulls itself across the floor on long clawed arms with trailing bandaged stumps.
 */
function createLeglessVentRig(initialCosmetic = 'default'): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const skinMat = makeCharMat(0xffffff, getSkinTex('z_vent', '#7e9399', '#6e1922', true));
  const scrubMat = makeCharMat(0xffffff, getFabricTex('vent_scrubs', '#3c6e78', '#254a52', 'scrubs'));
  const bandageMat = makeCharMat(0xd6d3c7);

  // Horizontal torso hovering just off the ground (y ~ 0.28m)
  const torso = new THREE.Group();
  torso.position.set(0, 0.28, 0);
  torso.rotation.x = 1.24; // pitched nearly flat belly-down!
  root.add(torso);

  const chest = new THREE.Mesh(makeSculptedTorsoGeo(0.21, 0.17, 0.56), scrubMat);
  chest.scale.set(1.06, 1.0, 0.72);
  torso.add(chest);

  // Torn bloody waist + bandaged legless stumps (unmistakably ZERO legs!)
  const waistWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.145, 0.16, 10), bandageMat);
  waistWrap.scale.set(1.05, 1.0, 0.68);
  waistWrap.position.y = -0.05;
  torso.add(waistWrap);
  for (const s of [-1, 1]) {
    const stump = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.08, 5, 7), bandageMat);
    stump.position.set(s * 0.095, -0.15, 0);
    stump.rotation.z = s * 0.16;
    torso.add(stump);
  }

  // Exposed spine knots along back
  const boneMat = makeCharMat(0xd6cfc0);
  for (let i = 0; i < 4; i++) {
    const vert = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), boneMat);
    vert.position.set(0, 0.06 + i * 0.11, -0.13);
    torso.add(vert);
  }

  const { head, jaw } = buildExpressiveHead({
    skinMat,
    scale: 0.96,
    isZombie: true,
    eyeHex: 0x38bdf8,
    jawOpen: true,
  });
  head.position.set(0, 0.56, 0.02);
  head.rotation.x = -1.08; // cranes head up to stare forward!
  torso.add(head);

  // Long muscular dragging arms with claws
  const leftArm = buildArticulatedArm({
    side: 1,
    x: 0.24,
    y: 0.46,
    upperLen: 0.34,
    lowerLen: 0.34,
    radius: 0.062,
    upperMat: scrubMat,
    lowerMat: skinMat,
    handMat: skinMat,
    clawed: true,
  });
  const rightArm = buildArticulatedArm({
    side: -1,
    x: 0.24,
    y: 0.46,
    upperLen: 0.34,
    lowerLen: 0.34,
    radius: 0.062,
    upperMat: scrubMat,
    lowerMat: skinMat,
    handMat: skinMat,
    clawed: true,
  });
  torso.add(leftArm.upper, rightArm.upper);

  addInkOutlines(group, 0.012);
  enableCharShadows(group);

  const cosmetics = buildHeroCosmeticMeshes('crawler', head, torso, leftArm, rightArm);
  const setCosmetic = (cosmeticId: string) => {
    for (const [id, objs] of cosmetics) {
      const show = id === cosmeticId;
      for (const o of objs) o.visible = show;
    }
  };
  setCosmetic(initialCosmetic);

  const setHighlighted = attachCharHighlight(group);
  const setHealthBar = attachCharHealthBar(group, 0.95);
  let phase = Math.random() * Math.PI * 2;

  return {
    group,
    setHighlighted,
    setHealthBar,
    setCosmetic,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      if (state === 'dead') {
        torso.position.y += (0.14 - torso.position.y) * Math.min(1, step * 8);
        torso.rotation.x += (1.52 - torso.rotation.x) * Math.min(1, step * 8);
        return;
      }
      const moving = speed > 0.08;
      if (moving) phase += step * (6.2 + speed * 2.8);
      const pull = moving ? Math.sin(phase) : Math.sin(time * 2.2) * 0.12;

      torso.position.y = 0.26 + (moving ? Math.abs(Math.cos(phase)) * 0.05 : 0);
      torso.rotation.z = moving ? pull * 0.14 : 0;
      head.rotation.y = Math.sin(time * 2.1) * 0.18;
      jaw.rotation.x = 0.22 + (state === 'attack' ? Math.abs(Math.sin(time * 16)) * 0.35 : 0);

      // Alternating crawl-pull arm strokes!
      leftArm.upper.rotation.x = -1.75 + pull * 0.68;
      rightArm.upper.rotation.x = -1.75 - pull * 0.68;
      leftArm.lower.rotation.x = -0.65 - Math.max(0, pull) * 0.45;
      rightArm.lower.rotation.x = -0.65 - Math.max(0, -pull) * 0.45;
    },
  };
}

// ============================================================================
// 2. BESPOKE 3D HUMAN RIGS (ZERO HALO VISORS — DISTINCT FACES & UNIFORMS!)
// ============================================================================
let civVariantCounter = 0;
const CIV_STYLES = [
  { base: '#a84735', accent: '#3d1c16', beanie: 0x334155, pants: 0x364a66 },
  { base: '#2c6e6a', accent: '#163b38', beanie: 0xc28a38, pants: 0x333c4a },
  { base: '#b57f2d', accent: '#5e3f12', beanie: 0x4b3b32, pants: 0x3d4f69 },
  { base: '#75384b', accent: '#3b1925', beanie: 0x1e3a5f, pants: 0x2f3b4a },
];

export function createBespokeHumanRig(archetype: HumanArchetype): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const isCiv = archetype === 'civilian';
  const isBoss = archetype === 'nemesis_dale' || archetype === 'nemesis_mara';
  const isHeavy = archetype === 'heavy';
  const isOfficer = archetype === 'officer';
  const civStyle = CIV_STYLES[civVariantCounter++ % CIV_STYLES.length];
  const scale = isHeavy ? 1.14 : isBoss ? 1.08 : isCiv ? 0.96 : 1.0;

  const skinMat = makeCharMat(0xffffff, getSkinTex('h_warm', '#dfa985', 'rgba(72,48,36,0.28)', false));
  const pantsMat = makeCharMat(
    isCiv
      ? civStyle.pants
      : archetype === 'pyro'
        ? 0xca8a04
        : archetype === 'nemesis_dale'
          ? 0x5c5340
          : isHeavy
            ? 0x1b2430
            : 0x27313d
  );
  const bootMat = makeCharMat(0x211b18);

  let torsoMat: THREE.MeshToonMaterial;
  if (isCiv) {
    torsoMat = makeCharMat(0xffffff, getFabricTex(`civ_${civStyle.base}`, civStyle.base, civStyle.accent, 'plaid'));
  } else if (archetype === 'guard') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('guard_bdu', '#44533c', '#2d3927', 'camo'));
  } else if (archetype === 'shotgunner') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('shotgun_vest', '#1e293b', '#dc2626', 'riot'));
  } else if (archetype === 'heavy') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('heavy_armor', '#253140', '#64748b', 'riot'));
  } else if (archetype === 'officer') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('officer_coat', '#3a4a3c', '#d97706', 'trench'));
  } else if (archetype === 'sniper') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('sniper_ghillie', '#374736', '#212b20', 'camo'));
  } else if (archetype === 'pyro') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('pyro_hazmat', '#eab308', '#18181b', 'hazmat'));
  } else if (archetype === 'nemesis_dale') {
    torsoMat = makeCharMat(0xffffff, getFabricTex('dale_trench', '#a8966e', '#5c4f33', 'trench'));
  } else {
    torsoMat = makeCharMat(0xffffff, getFabricTex('mara_trench', '#1f2937', '#0f172a', 'trench'));
  }

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.94 * scale;
  root.add(pelvis);

  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.18 * scale, 9, 7), pantsMat);
  hips.scale.set(1.08, 0.72, 0.84);
  pelvis.add(hips);

  const torso = new THREE.Group();
  torso.position.y = 0.05 * scale;
  pelvis.add(torso);

  const chestH = 0.54 * scale;
  const ribcage = new THREE.Mesh(
    makeSculptedTorsoGeo(0.225 * scale, 0.175 * scale, chestH),
    torsoMat
  );
  ribcage.scale.set(isHeavy ? 1.22 : 1.06, 1.0, isHeavy ? 0.88 : 0.76);
  torso.add(ribcage);

  let officerBeaconMesh: THREE.Mesh | null = null;

  // Archetype torso silhouette gear
  if (archetype === 'guard') {
    // Chest rig + mag pouches + walkie talkie on shoulder
    const rig = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.28), makeCharMat(0x283226));
    rig.position.set(0, 0.3, 0.02);
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.05), makeCharMat(0x18181b));
    radio.position.set(-0.18, 0.44, 0.14);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 5), makeCharMat(0x111827));
    ant.position.set(-0.18, 0.58, 0.14);
    torso.add(rig, radio, ant);
  } else if (archetype === 'shotgunner') {
    // Heavy padded shoulder pads + diagonal red shotgun shell bandolier!
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.04), makeCharMat(0x18181b));
    band.rotation.z = 0.52;
    band.position.set(0, 0.3, 0.175);
    torso.add(band);
    for (let i = -2; i <= 2; i++) {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.048, 6), makeCharMat(0xdc2626));
      shell.rotation.z = Math.PI * 0.5 + 0.52;
      shell.position.set(i * 0.042, 0.3 + i * 0.058, 0.195);
      torso.add(shell);
    }
  } else if (isHeavy) {
    // Bulky riveted ballistic armor chest plate + steel shoulder pauldrons
    const plateMat = makeCharMat(0x334155);
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.36), plateMat);
    chestPlate.position.set(0, 0.34, 0.03);
    const hazStrip = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.38), makeCharMat(0xf59e0b));
    hazStrip.position.set(0, 0.22, 0.03);
    torso.add(chestPlate, hazStrip);
    for (const s of [-1, 1]) {
      const pld = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65), plateMat);
      pld.position.set(s * 0.33, chestH * 0.88, 0);
      pld.rotation.z = s * -0.45;
      torso.add(pld);
    }
  } else if (isOfficer) {
    // Boxy military Radio Backpack + tall whip antenna + pulsing amber beacon!
    const packMat = makeCharMat(0x27322a);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.2), packMat);
    pack.position.set(0, 0.34, -0.2);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.04), makeCharMat(0x18181b));
    panel.position.set(0, 0.42, -0.31);
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.95, 5), makeCharMat(0x1e293b));
    whip.position.set(0.11, 0.9, -0.24);
    whip.rotation.z = -0.06;
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 7),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    beacon.name = '__no_outline__';
    beacon.position.set(0.14, 1.38, -0.24);
    beacon.userData.radioBeacon = true;
    officerBeaconMesh = beacon;
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.036, 6, 12), makeCharMat(0xd97706));
    sash.rotation.x = Math.PI * 0.5;
    sash.position.y = chestH * 0.96;
    torso.add(pack, panel, whip, beacon, sash);
  } else if (archetype === 'sniper') {
    // Draped mossy ghillie mantle/cape over shoulders
    const cape = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.54, 8, 1, true), torsoMat);
    cape.position.set(0, 0.34, -0.04);
    torso.add(cape);
  } else if (archetype === 'pyro') {
    // Twin red fuel tanks on back + brass pressure gauge
    const tankMat = makeCharMat(0xb91c1c);
    for (const s of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.48, 8), tankMat);
      tank.position.set(s * 0.11, 0.32, -0.22);
      torso.add(tank);
    }
  } else if (isBoss) {
    // Flared military longcoat skirt + gold officer epaulettes + crimson/gold sash
    const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.29, 0.5, 11), torsoMat);
    coat.scale.set(1.06, 1.0, 0.78);
    coat.position.y = -0.14;
    const epMat = makeCharMat(0xeab308);
    for (const s of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.09), epMat);
      ep.position.set(s * 0.24, chestH * 0.96, 0);
      torso.add(ep);
    }
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.042, 6, 12),
      makeCharMat(archetype === 'nemesis_dale' ? 0x991b1b : 0x334155)
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = chestH * 0.96;
    torso.add(coat, scarf);
  } else if (isCiv) {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.04, 6, 12), makeCharMat(civStyle.beanie));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = chestH * 0.96;
    torso.add(scarf);
  }

  // Head + distinct headwear (ZERO sci-fi Halo visors!)
  const { head } = buildExpressiveHead({
    skinMat: archetype === 'shotgunner' || isHeavy ? makeCharMat(0x1c212b) : skinMat,
    scale,
    isZombie: false,
    eyeHex: 0x1e293b,
  });
  head.position.set(0, chestH + 0.02, 0.01);
  torso.add(head);

  if (isCiv) {
    const beanie = new THREE.Mesh(
      new THREE.SphereGeometry(0.155 * scale, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56),
      makeCharMat(civStyle.beanie)
    );
    beanie.position.set(0, 0.22 * scale, -0.01);
    head.add(beanie);
  } else if (archetype === 'guard') {
    // Open-face olive fatigue patrol cap with brim (human face completely visible!)
    const capMat = makeCharMat(0x364430);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.09, 10), capMat);
    crown.position.set(0, 0.28, -0.005);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.018, 0.14), capMat);
    brim.position.set(0, 0.252, 0.115);
    brim.rotation.x = 0.12;
    head.add(crown, brim);
  } else if (archetype === 'shotgunner') {
    // Tactical ribbed helmet (open eye cutout on balaclava!)
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      makeCharMat(0x1e293b)
    );
    helm.position.set(0, 0.23, -0.01);
    head.add(helm);
  } else if (isHeavy) {
    // Heavy dome riot helmet with armored jaw-guard & narrow illuminated slit visor
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.195, 10, 8), makeCharMat(0x1e293b));
    helm.position.set(0, 0.22, 0);
    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.036, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    slit.name = '__no_outline__';
    slit.position.set(0, 0.23, 0.185);
    head.add(helm, slit);
  } else if (isOfficer) {
    // Peaked olive comms officer cap with bright amber command band
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.148, 0.075, 12), makeCharMat(0x3a4a3c));
    capTop.position.set(0, 0.295, 0);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.153, 0.153, 0.038, 12), makeCharMat(0xf59e0b));
    band.position.set(0, 0.258, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.018, 0.12), makeCharMat(0x111827));
    visor.position.set(0, 0.242, 0.12);
    visor.rotation.x = 0.18;
    head.add(capTop, band, visor);
  } else if (archetype === 'sniper') {
    // Pointed ghillie hood + glowing rangefinder monocular
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 8), torsoMat);
    hood.rotation.x = -0.35;
    hood.position.set(0, 0.29, -0.04);
    const mono = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.06, 7), makeCharMat(0x1e293b));
    mono.rotation.x = Math.PI / 2;
    mono.position.set(0.055, 0.205, 0.155);
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.018, 7), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    gl.position.set(0.055, 0.205, 0.186);
    gl.userData.noOutline = true;
    head.add(hood, mono, gl);
  } else if (archetype === 'pyro') {
    // Yellow hazmat hood + twin black respirator canisters
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 8), torsoMat);
    hood.position.set(0, 0.21, -0.005);
    const filterMat = makeCharMat(0x18181b);
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), filterMat);
      f.rotation.x = Math.PI / 2;
      f.position.set(s * 0.065, 0.145, 0.165);
      head.add(f);
    }
    head.add(hood);
  } else if (archetype === 'nemesis_dale') {
    // Peaked military officer cap with gold visor braid!
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.08, 12), makeCharMat(0x8c7b56));
    capTop.position.set(0, 0.305, 0);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.04, 12), makeCharMat(0x1c1917));
    band.position.set(0, 0.262, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.13), makeCharMat(0x111111));
    visor.position.set(0, 0.246, 0.125);
    visor.rotation.x = 0.2;
    const badge = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), makeCharMat(0xeab308));
    badge.position.set(0, 0.305, 0.175);
    head.add(capTop, band, visor, badge);
  } else if (archetype === 'nemesis_mara') {
    // Tilted crimson/charcoal military beret!
    const beret = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 7), makeCharMat(0x7f1d1d));
    beret.scale.set(1.12, 0.44, 1.06);
    beret.position.set(0.03, 0.31, -0.01);
    beret.rotation.z = -0.24;
    head.add(beret);
  }

  // Arms & Legs
  const leftArm = buildArticulatedArm({
    side: 1,
    x: (isHeavy ? 0.31 : 0.26) * scale,
    y: chestH * 0.88,
    upperLen: 0.29 * scale,
    lowerLen: 0.27 * scale,
    radius: (isHeavy ? 0.08 : 0.064) * scale,
    upperMat: torsoMat,
    lowerMat: torsoMat,
    handMat: archetype === 'pyro' || isHeavy ? makeCharMat(0x18181b) : skinMat,
  });
  const rightArm = buildArticulatedArm({
    side: -1,
    x: (isHeavy ? 0.31 : 0.26) * scale,
    y: chestH * 0.88,
    upperLen: 0.29 * scale,
    lowerLen: 0.27 * scale,
    radius: (isHeavy ? 0.08 : 0.064) * scale,
    upperMat: torsoMat,
    lowerMat: torsoMat,
    handMat: archetype === 'pyro' || isHeavy ? makeCharMat(0x18181b) : skinMat,
  });
  torso.add(leftArm.upper, rightArm.upper);

  // Riot Heavy ballistic steel shield on left forearm (blocks frontal 120° gunfire & bites!)
  if (isHeavy) {
    const shieldGroup = new THREE.Group();
    const shieldPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 1.08, 0.075),
      makeCharMat(0x1f2a37)
    );
    shieldPlate.userData.isRiotShield = true;
    const shieldViewport = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 0.095),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    shieldViewport.name = '__no_outline__';
    shieldViewport.position.set(0, 0.32, 0.01);
    const shieldStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.61, 0.11, 0.088),
      makeCharMat(0xf59e0b)
    );
    shieldStripe.position.set(0, -0.05, 0.01);
    const shieldEdge = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.06, 0.095),
      makeCharMat(0x475569)
    );
    shieldEdge.position.set(0, 0.52, 0);
    const shieldEdgeBot = shieldEdge.clone();
    shieldEdgeBot.position.set(0, -0.52, 0);
    shieldGroup.add(shieldPlate, shieldViewport, shieldStripe, shieldEdge, shieldEdgeBot);
    shieldGroup.position.set(-0.08, -0.18, 0.24);
    shieldGroup.rotation.set(Math.PI * 0.42, 0.25, 0);
    leftArm.lower.add(shieldGroup);
  }

  // Guard weapon + shoulder flashlight mount
  const flashlightOrigin = new THREE.Object3D();
  flashlightOrigin.position.set(0.18 * scale, 1.44 * scale, 0.28 * scale);
  group.add(flashlightOrigin);

  let flashLensMat: THREE.MeshBasicMaterial | null = null;
  if (!isCiv) {
    const gunMat = makeCharMat(0x1f2630);
    const isLong = archetype === 'sniper';
    const barrelLen = isLong ? 0.92 : archetype === 'shotgunner' ? 0.68 : 0.56;
    const gun = new THREE.Group();
    const rec = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.32), gunMat);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, barrelLen, 7), gunMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, 0.02, barrelLen * 0.42);
    gun.add(rec, bar);
    if (archetype === 'guard' || isBoss) {
      flashLensMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), flashLensMat);
      bulb.position.set(0.04, 0.01, barrelLen * 0.75);
      bulb.userData.noOutline = true;
      gun.add(bulb);
    }
    gun.position.set(0, -0.28 * scale, 0.14);
    gun.rotation.x = Math.PI * 0.5;
    rightArm.lower.add(gun);
  }

  const leftLeg = buildArticulatedLeg({
    side: 1,
    x: 0.125 * scale,
    y: -0.04 * scale,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: 0.078 * scale,
    pantsMat,
    bootMat,
  });
  const rightLeg = buildArticulatedLeg({
    side: -1,
    x: 0.125 * scale,
    y: -0.04 * scale,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: 0.078 * scale,
    pantsMat,
    bootMat,
  });
  pelvis.add(leftLeg.upper, rightLeg.upper);

  // Downed & infected emerald bio-ring
  const infRingGeo = new THREE.RingGeometry(0.42, 0.58, 22);
  infRingGeo.rotateX(-Math.PI / 2);
  const infRingMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const infRing = new THREE.Mesh(infRingGeo, infRingMat);
  infRing.name = '__no_outline__';
  infRing.position.y = 0.05;
  infRing.visible = false;
  group.add(infRing);

  addInkOutlines(group, 0.013);
  enableCharShadows(group);

  const setHighlighted = attachCharHighlight(group);
  const setHealthBar = attachCharHealthBar(group, 2.08 * scale);
  let phase = Math.random() * Math.PI * 2;

  return {
    group,
    flashlightOrigin,
    setHighlighted,
    setHealthBar,
    setFlashlightColor(hex: number) {
      if (flashLensMat) flashLensMat.color.setHex(hex);
    },
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      if (officerBeaconMesh) {
        const bp = 1 + Math.sin(time * 7.2) * 0.34;
        officerBeaconMesh.scale.setScalar(bp);
      }
      infRing.visible = state === 'infected';
      if (state === 'infected') {
        const p = 1 + Math.sin(time * 5.2) * 0.12;
        infRing.scale.set(p, 1, p);
        pelvis.position.y += (0.2 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }
      if (state === 'dead') {
        pelvis.position.y += (0.18 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }
      if (state === 'injured') {
        pelvis.position.y += (0.34 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (1.18 - root.rotation.x) * Math.min(1, step * 8);
        leftArm.upper.rotation.x = -1.6 + Math.sin(time * 5) * 0.35;
        rightArm.upper.rotation.x = -1.6 - Math.sin(time * 5) * 0.35;
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 10);
      const moving = speed > 0.12;
      if (moving) phase += step * (5.6 + speed * 1.9);
      const swing = moving ? Math.sin(phase) : 0;

      pelvis.position.y =
        0.94 * scale + (moving ? Math.abs(Math.cos(phase)) * 0.048 : Math.sin(time * 2.1) * 0.012);
      torso.rotation.x = moving ? 0.08 : 0.02;
      torso.rotation.z = moving ? swing * 0.04 : 0;
      head.rotation.y = !moving ? Math.sin(time * 1.15) * 0.28 : 0;

      leftLeg.upper.rotation.x = swing * 0.72;
      rightLeg.upper.rotation.x = -swing * 0.72;
      leftLeg.lower.rotation.x = moving ? Math.max(0, -swing) * 0.62 + 0.06 : 0.05;
      rightLeg.lower.rotation.x = moving ? Math.max(0, swing) * 0.62 + 0.06 : 0.05;

      if (state === 'warm_hands') {
        leftArm.upper.rotation.x = -1.15;
        rightArm.upper.rotation.x = -1.15;
        leftArm.lower.rotation.x = -0.35 + Math.sin(time * 6) * 0.1;
        rightArm.lower.rotation.x = -0.35 - Math.sin(time * 6) * 0.1;
      } else if (!isCiv) {
        const aiming = state === 'aim' || state === 'attack';
        rightArm.upper.rotation.x = aiming ? -1.42 : -0.82;
        rightArm.lower.rotation.x = aiming ? -0.18 : -0.58;
        if (isHeavy) {
          leftArm.upper.rotation.x = aiming ? -1.18 : -1.02;
          leftArm.upper.rotation.y = -0.22;
          leftArm.lower.rotation.x = -0.38;
        } else {
          leftArm.upper.rotation.x = aiming ? -1.28 : -0.78;
          leftArm.upper.rotation.y = -0.38;
          leftArm.lower.rotation.x = -0.62;
        }
      } else {
        leftArm.upper.rotation.x = -swing * 0.55;
        rightArm.upper.rotation.x = swing * 0.55;
        leftArm.lower.rotation.x = -0.2;
        rightArm.lower.rotation.x = -0.2;
      }
    },
  };
}

// ============================================================================
// 3. BESPOKE COLE MERCER (ALPHA Z) & CO-OP PARTNER RIGS
// ============================================================================
export function createBespokeAlphaZRig(isCoopPartner = false): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const skinMat = makeCharMat(0xffffff, getSkinTex('cole_skin', isCoopPartner ? '#8da3a8' : '#94a895', '#5b1e24', true));
  const coatMat = makeCharMat(
    0xffffff,
    getFabricTex(isCoopPartner ? 'partner_coat' : 'cole_coat', isCoopPartner ? '#2a4a5e' : '#4d5d3f', isCoopPartner ? '#172a36' : '#2d3824', 'hoodie')
  );
  const pantsMat = makeCharMat(0x28323d);
  const bootMat = makeCharMat(0x3a2a1e);
  const scarfMat = makeCharMat(isCoopPartner ? 0x38bdf8 : 0x6b3a2a);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.96;
  root.add(pelvis);

  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.185, 9, 7), pantsMat);
  hips.scale.set(1.1, 0.74, 0.85);
  pelvis.add(hips);

  const torso = new THREE.Group();
  torso.position.y = 0.06;
  pelvis.add(torso);

  const chest = new THREE.Mesh(makeSculptedTorsoGeo(0.235, 0.185, 0.54), coatMat);
  chest.scale.set(1.06, 1.0, 0.76);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.048, 12, 20), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.54;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.15), makeCharMat(0x524634));
  pack.position.set(0, 0.3, -0.2);
  torso.add(chest, scarf, pack);

  const { head } = buildExpressiveHead({
    skinMat,
    scale: 1.0,
    isZombie: true,
    eyeHex: isCoopPartner ? 0x38bdf8 : 0x4ade80,
    jawOpen: false,
  });
  head.position.set(0, 0.56, 0.02);
  torso.add(head);

  if (isCoopPartner) {
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.158, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58), makeCharMat(0x164e63));
    beanie.position.set(0, 0.22, -0.01);
    head.add(beanie);
  } else {
    // Cole's rugged weathered hair + dropped collar hood
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), makeCharMat(0x28201b));
    hair.position.set(0, 0.225, -0.01);
    head.add(hair);
  }

  const leftArm = buildArticulatedArm({
    side: 1,
    x: 0.26,
    y: 0.47,
    upperLen: 0.29,
    lowerLen: 0.27,
    radius: 0.066,
    upperMat: coatMat,
    lowerMat: coatMat,
    handMat: skinMat,
    clawed: false,
  });
  const rightArm = buildArticulatedArm({
    side: -1,
    x: 0.26,
    y: 0.47,
    upperLen: 0.29,
    lowerLen: 0.27,
    radius: 0.066,
    upperMat: coatMat,
    lowerMat: coatMat,
    handMat: skinMat,
    clawed: false,
  });
  torso.add(leftArm.upper, rightArm.upper);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.28, 0.08);
  weaponMount.rotation.x = Math.PI * 0.5;
  rightArm.lower.add(weaponMount);
  const { pistol, shotgun } = buildGunProps();
  weaponMount.add(pistol, shotgun);

  const leftLeg = buildArticulatedLeg({
    side: 1,
    x: 0.125,
    y: -0.04,
    thighLen: 0.44,
    shinLen: 0.42,
    radius: 0.08,
    pantsMat,
    bootMat,
  });
  const rightLeg = buildArticulatedLeg({
    side: -1,
    x: 0.125,
    y: -0.04,
    thighLen: 0.44,
    shinLen: 0.42,
    radius: 0.08,
    pantsMat,
    bootMat,
  });
  pelvis.add(leftLeg.upper, rightLeg.upper);

  addInkOutlines(group, 0.014);
  enableCharShadows(group);

  let equipped: WeaponId = 'none';
  let walkPhase = 0;
  let crouchBlend = 0;
  const setHighlighted = attachCharHighlight(group);
  const setHealthBar = attachCharHealthBar(group, 2.08);

  return {
    group,
    setWeapon(w: WeaponId) {
      equipped = w;
      pistol.visible = w === 'pistol';
      shotgun.visible = w === 'shotgun';
    },
    setHighlighted,
    setHealthBar,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      crouchBlend += ((state === 'crouch' ? 1 : 0) - crouchBlend) * Math.min(1, step * 12);
      if (state === 'dead') {
        pelvis.position.y += (0.18 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }
      root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 10);
      const moving = speed > 0.12;
      if (moving) walkPhase += step * (5.8 + speed * 2.0);
      const swing = moving ? Math.sin(walkPhase) : 0;

      pelvis.position.y = 0.96 - 0.42 * crouchBlend + (moving ? Math.abs(Math.cos(walkPhase)) * 0.05 : Math.sin(time * 2.2) * 0.012);
      torso.rotation.x = 0.08 + 0.56 * crouchBlend + (state === 'attack' ? 0.3 : 0);
      head.rotation.x = -torso.rotation.x * 0.78;

      leftLeg.upper.rotation.x = swing * 0.78 - 0.85 * crouchBlend;
      rightLeg.upper.rotation.x = -swing * 0.78 - 0.85 * crouchBlend;
      leftLeg.lower.rotation.x = Math.max(0, -swing) * 0.65 + 1.2 * crouchBlend;
      rightLeg.lower.rotation.x = Math.max(0, swing) * 0.65 + 1.2 * crouchBlend;

      if (equipped !== 'none') {
        rightArm.upper.rotation.x = -1.25 - torso.rotation.x * 0.4;
        rightArm.lower.rotation.x = -0.3;
        leftArm.upper.rotation.x = equipped === 'shotgun' ? -1.15 : -0.45;
        leftArm.lower.rotation.x = -0.5;
      } else {
        leftArm.upper.rotation.x = -swing * 0.65 - 0.55 * crouchBlend;
        rightArm.upper.rotation.x = swing * 0.65 - 0.55 * crouchBlend;
        leftArm.lower.rotation.x = -0.35 - 0.4 * crouchBlend;
        rightArm.lower.rotation.x = -0.35 - 0.4 * crouchBlend;
      }
    },
  };
}
