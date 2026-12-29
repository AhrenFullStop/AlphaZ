import * as THREE from 'three';
import { createToonGradientMap } from '../textures';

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
export function getInkOutlineMat(thickness = 0.0095, colorHex = 0x0b1019): THREE.ShaderMaterial {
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

export function addInkOutlines(root: THREE.Object3D, thickness = 0.0095): void {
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

export function enableCharShadows(root: THREE.Object3D): void {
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

export function makePsxTexture(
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

export function getFabricTex(key: string, base: string, accent: string, style: 'camo' | 'plaid' | 'hoodie' | 'hazmat' | 'scrubs' | 'riot' | 'bio' | 'trench'): THREE.CanvasTexture {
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

export function getSkinTex(key: string, base: string, scarColor: string, isZombie: boolean): THREE.CanvasTexture {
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
export function getCharBumpTex(): THREE.CanvasTexture {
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


export function makeCharMat(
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
export type CharMatExtra = Partial<THREE.MeshToonMaterialParameters> & {
  roughness?: number;
  metalness?: number;
};

