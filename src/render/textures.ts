import * as THREE from 'three';

export interface WetAsphaltTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

let cachedToonGradient: THREE.DataTexture | null = null;
let cachedWetAsphalt: WetAsphaltTextureSet | null = null;
let cachedWoodPlank: THREE.CanvasTexture | null = null;
let cachedConcrete: THREE.CanvasTexture | null = null;
let cachedConcreteNormal: THREE.CanvasTexture | null = null;
let cachedChainlink: THREE.CanvasTexture | null = null;
let cachedBlueprintGrid: THREE.CanvasTexture | null = null;
let cachedClapboard: THREE.CanvasTexture | null = null;
let cachedCorrugatedRoof: THREE.CanvasTexture | null = null;
let cachedInteriorFloor: THREE.CanvasTexture | null = null;
let cachedFoliage: THREE.CanvasTexture | null = null;
let cachedRustedSteel: THREE.CanvasTexture | null = null;

/**
 * Shared 3-band crisp painterly toon shading gradient map (Tunic / Risk of Rain 2 / Dredge feel).
 * Shadow band stays lifted (~48% luminance) so characters and props never turn into muddy black blobs.
 */
export function createToonGradientMap(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;

  // 4 crisp stepped graphic-novel cel bands: deep ink shadow -> cool slate -> midtone -> sunlit pop
  const bands = [92, 152, 214, 255];
  const data = new Uint8Array(new ArrayBuffer(bands.length * 4));
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;

  cachedToonGradient = tex;
  return cachedToonGradient;
}

/** Deterministic seeded PRNG (Mulberry32) so procedural textures look handcrafted & consistent. */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seamless tileable 2D periodic value noise (zero visible seams or repeating ovals). */
function createPeriodicNoise(period: number, seed: number): (x: number, y: number) => number {
  const rng = createRng(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng();
  }
  const at = (ix: number, iy: number) => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    return grid[wy * period + wx];
  };
  return (x: number, y: number) => {
    const fx = x * period;
    const fy = y * period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for procedural texture generation');
  }
  return [canvas, ctx];
}

function configureTiling(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rain-damp twilight asphalt with seamless organic fBm moisture variation
 * (roughness ~0.34 in damp depressions up to ~0.76 on textured aggregate —
 * NO artificial repeating bright ovals!) tuned to read crisply under vivid twilight moonlight.
 */
export function createWetAsphaltTextures(): WetAsphaltTextureSet {
  if (cachedWetAsphalt) return cachedWetAsphalt;

  const size = 512;
  const rng = createRng(4109);

  const [colorCanvas, cCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [normalCanvas, nCtx] = makeCanvas(size, size);

  const nLow = createPeriodicNoise(4, 101);
  const nMid = createPeriodicNoise(9, 207);
  const nHigh = createPeriodicNoise(20, 313);
  const nFine = createPeriodicNoise(48, 419);

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pIdx = y * size + x;
      const idx = pIdx * 4;

      const fbm = nLow(u, v) * 0.52 + nMid(u, v) * 0.30 + nHigh(u, v) * 0.14 + nFine(u, v) * 0.04;
      const grain = nFine(u * 2.0, v * 2.0) * 0.65 + (rng() - 0.5) * 0.35;

      // Distinct damp troughs & glassy rain puddles (down to ~0.09 roughness) matching fable52-fps-repro
      const wetness = Math.max(0, Math.min(1, (fbm - 0.40) * 2.65));
      const smoothWet = wetness * wetness * (3 - 2 * wetness);
      const puddleMask = Math.max(0, Math.min(1, (smoothWet - 0.56) * 2.6));
      const roughRaw = 0.78 - smoothWet * 0.44 - puddleMask * 0.25 + (grain - 0.5) * 0.08 * (1 - puddleMask);
      const clampedR = Math.max(22, Math.min(210, Math.round(roughRaw * 255)));

      // Lifted twilight slate-blue asphalt, slightly darker in mirror-smooth puddles
      const baseR = 58 - smoothWet * 15 - puddleMask * 8 + (grain - 0.5) * 14 * (1 - puddleMask * 0.7);
      const baseG = 72 - smoothWet * 14 - puddleMask * 7 + (grain - 0.5) * 14 * (1 - puddleMask * 0.7);
      const baseB = 94 - smoothWet * 12 - puddleMask * 4 + (grain - 0.5) * 16 * (1 - puddleMask * 0.7);

      cImg.data[idx] = Math.max(20, Math.min(122, Math.round(baseR)));
      cImg.data[idx + 1] = Math.max(28, Math.min(138, Math.round(baseG)));
      cImg.data[idx + 2] = Math.max(42, Math.min(168, Math.round(baseB)));
      cImg.data[idx + 3] = 255;

      rImg.data[idx] = clampedR;
      rImg.data[idx + 1] = clampedR;
      rImg.data[idx + 2] = clampedR;
      rImg.data[idx + 3] = 255;

      const hNorm = 0.5 + (grain - 0.5) * 0.28 * (1 - puddleMask * 0.92) + (fbm - 0.5) * 0.14 * (1 - puddleMask);
      heights[pIdx] = hNorm;
      const clampedB = Math.max(40, Math.min(220, Math.round(hNorm * 255)));
      bImg.data[idx] = clampedB;
      bImg.data[idx + 1] = clampedB;
      bImg.data[idx + 2] = clampedB;
      bImg.data[idx + 3] = 255;
    }
  }

  // Sobel height-to-normal conversion (fable52-fps-repro style)
  const k = 3.2;
  for (let y = 0; y < size; y++) {
    const yu = (y + size - 1) % size;
    const yd = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xl = (x + size - 1) % size;
      const xr = (x + 1) % size;
      const nx = -(heights[y * size + xr] - heights[y * size + xl]) * k;
      const ny = (heights[yd * size + x] - heights[yu * size + x]) * k;
      const invLen = 1 / Math.hypot(nx, ny, 1);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  cCtx.strokeStyle = 'rgba(20, 30, 46, 0.42)';
  bCtx.strokeStyle = 'rgba(58, 58, 58, 0.65)';
  cCtx.lineWidth = 1.5;
  bCtx.lineWidth = 2;
  for (let c = 0; c < 9; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    let ang = rng() * Math.PI * 2;
    const segs = 6 + Math.floor(rng() * 8);
    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < segs; s++) {
      ang += (rng() - 0.5) * 0.85;
      cx += Math.cos(ang) * (12 + rng() * 18);
      cy += Math.sin(ang) * (12 + rng() * 18);
      cCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  const map = configureTiling(new THREE.CanvasTexture(colorCanvas), true);
  const roughnessMap = configureTiling(new THREE.CanvasTexture(roughCanvas), false);
  const bumpMap = configureTiling(new THREE.CanvasTexture(bumpCanvas), false);
  const normalMap = configureTiling(new THREE.CanvasTexture(normalCanvas), false);

  cachedWetAsphalt = { map, roughnessMap, bumpMap, normalMap };
  return cachedWetAsphalt;
}

/**
 * Handcrafted weathered wood plank texture with rich warm grain, knots, and seams.
 */
export function createWoodPlankTexture(): THREE.CanvasTexture {
  if (cachedWoodPlank) return cachedWoodPlank;

  const size = 256;
  const rng = createRng(8821);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#6e5036';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 6;
  const plankW = size / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const x = i * plankW;
    const toneShift = Math.floor((rng() - 0.5) * 30);
    const r = 132 + toneShift;
    const g = 98 + Math.floor(toneShift * 0.78);
    const b = 66 + Math.floor(toneShift * 0.56);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(x + 1, 0, plankW - 2, size);

    const topLight = ctx.createLinearGradient(0, 0, 0, 48);
    topLight.addColorStop(0, 'rgba(205, 170, 128, 0.26)');
    topLight.addColorStop(1, 'rgba(205, 170, 128, 0)');
    ctx.fillStyle = topLight;
    ctx.fillRect(x + 1, 0, plankW - 2, 48);

    const rotGrad = ctx.createLinearGradient(0, size * 0.65, 0, size);
    rotGrad.addColorStop(0, 'rgba(28, 20, 14, 0)');
    rotGrad.addColorStop(1, 'rgba(26, 18, 13, 0.38)');
    ctx.fillStyle = rotGrad;
    ctx.fillRect(x + 1, size * 0.65, plankW - 2, size * 0.35);

    for (let gLine = 0; gLine < 20; gLine++) {
      const gx = x + 3 + rng() * (plankW - 6);
      ctx.strokeStyle = rng() > 0.45 ? 'rgba(42, 26, 14, 0.28)' : 'rgba(182, 146, 106, 0.22)';
      ctx.lineWidth = 0.8 + rng() * 1.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(
        gx + (rng() - 0.5) * 6,
        size * 0.33,
        gx + (rng() - 0.5) * 6,
        size * 0.66,
        gx + (rng() - 0.5) * 3,
        size
      );
      ctx.stroke();
    }

    if (rng() > 0.5) {
      ctx.fillStyle = 'rgba(46, 28, 16, 0.5)';
      ctx.beginPath();
      ctx.ellipse(x + plankW * (0.3 + rng() * 0.4), 48 + rng() * 160, 4, 9, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#241810';
    ctx.fillRect(x, 0, 2, size);

    ctx.fillStyle = '#333942';
    for (const ny of [26, size - 28]) {
      ctx.beginPath();
      ctx.arc(x + plankW * 0.3, ny, 2.2, 0, Math.PI * 2);
      ctx.arc(x + plankW * 0.7, ny, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  cachedWoodPlank = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedWoodPlank;
}

/**
 * Stylized painterly weathered concrete & masonry texture.
 */
export function createConcreteTexture(): THREE.CanvasTexture {
  if (cachedConcrete) return cachedConcrete;

  const size = 256;
  const rng = createRng(3317);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#7e8c9e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 110; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 42;
    const light = rng() > 0.48;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, light ? 'rgba(176, 192, 212, 0.22)' : 'rgba(50, 62, 78, 0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(24, 34, 48, 0.56)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  // Formwork panel bevel highlights & tie-rod dots
  ctx.strokeStyle = 'rgba(218, 228, 240, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5 + 2);
  ctx.lineTo(size, size * 0.5 + 2);
  ctx.moveTo(size * 0.5 + 2, 0);
  ctx.lineTo(size * 0.5 + 2, size);
  ctx.stroke();

  ctx.fillStyle = 'rgba(24, 32, 46, 0.55)';
  for (const [tx, ty] of [
    [24, 24], [104, 24], [152, 24], [232, 24],
    [24, 152], [104, 152], [152, 152], [232, 152],
  ]) {
    ctx.beginPath();
    ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized Borderlands corner ink cross-hatching
  ctx.strokeStyle = 'rgba(18, 24, 34, 0.34)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 9; i++) {
    const o = i * 5;
    ctx.beginPath();
    ctx.moveTo(2 + o, 4);
    ctx.lineTo(2, 4 + o);
    ctx.moveTo(size - 2 - o, size - 4);
    ctx.lineTo(size - 2, size - 4 - o);
    ctx.stroke();
  }

  // Bottom moisture grime band for grounded wall silhouette
  const grime = ctx.createLinearGradient(0, size * 0.72, 0, size);
  grime.addColorStop(0, 'rgba(20, 28, 36, 0)');
  grime.addColorStop(1, 'rgba(20, 28, 36, 0.44)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  for (let i = 0; i < 16; i++) {
    const dx = rng() * size;
    const len = 32 + rng() * 90;
    const drip = ctx.createLinearGradient(dx, 0, dx, len);
    drip.addColorStop(0, 'rgba(26, 36, 50, 0.38)');
    drip.addColorStop(1, 'rgba(26, 36, 50, 0)');
    ctx.fillStyle = drip;
    ctx.fillRect(dx, 0, 3 + rng() * 5, len);
  }

  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const v = 102 + Math.floor(rng() * 58);
    ctx.fillStyle = `rgba(${v}, ${v + 6}, ${v + 14}, 0.22)`;
    ctx.fillRect(x, y, 1, 1);
  }

  cachedConcrete = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedConcrete;
}

/**
 * Tangent-space concrete normal map (formwork joints, tie holes & aggregate pores)
 * matching fable52-fps-repro surface relief.
 */
export function createConcreteNormalMap(): THREE.CanvasTexture {
  if (cachedConcreteNormal) return cachedConcreteNormal;

  const size = 256;
  const rng = createRng(9137);
  const nFine = createPeriodicNoise(28, 709);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const seamH = Math.min(v, 1 - v, Math.abs(v - 0.5)) < 0.012 ? 0.35 : 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const seamV = Math.min(u, 1 - u, Math.abs(u - 0.5)) < 0.01 ? 0.3 : 0;
      const tx = ((u * 4 + 0.5) % 1) - 0.5;
      const ty = ((v * 2 + 0.5) % 1) - 0.5;
      const tieHole = Math.hypot(tx, ty * 2) < 0.055 ? 0.38 : 0;
      const grain = (nFine(u, v) - 0.5) * 0.24 + (rng() - 0.5) * 0.08;
      heights[y * size + x] = 0.5 + grain - seamH - seamV - tieHole;
    }
  }

  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const k = 2.6;
  for (let y = 0; y < size; y++) {
    const yu = (y + size - 1) % size;
    const yd = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xl = (x + size - 1) % size;
      const xr = (x + 1) % size;
      const nx = -(heights[y * size + xr] - heights[y * size + xl]) * k;
      const ny = (heights[yd * size + x] - heights[yu * size + x]) * k;
      const invLen = 1 / Math.hypot(nx, ny, 1);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedConcreteNormal = configureTiling(new THREE.CanvasTexture(canvas), false);
  return cachedConcreteNormal;
}

/**
 * Suburban horizontal clapboard siding texture.
 */
export function createClapboardSidingTexture(): THREE.CanvasTexture {
  if (cachedClapboard) return cachedClapboard;

  const size = 256;
  const rng = createRng(6211);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#6f8298';
  ctx.fillRect(0, 0, size, size);

  const boardCount = 10;
  const bh = size / boardCount;

  for (let i = 0; i < boardCount; i++) {
    const y = i * bh;
    const shift = Math.floor((rng() - 0.5) * 14);
    const grad = ctx.createLinearGradient(0, y, 0, y + bh);
    grad.addColorStop(0, `rgb(${118 + shift}, ${134 + shift}, ${154 + shift})`);
    grad.addColorStop(0.84, `rgb(${94 + shift}, ${108 + shift}, ${126 + shift})`);
    grad.addColorStop(1, `rgb(${54 + shift}, ${64 + shift}, ${78 + shift})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, size, bh);

    ctx.fillStyle = 'rgba(22, 30, 42, 0.6)';
    ctx.fillRect(0, y + bh - 2, size, 2);

    for (let s = 0; s < 10; s++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(198, 214, 232, 0.10)' : 'rgba(28, 38, 52, 0.12)';
      ctx.fillRect(rng() * size, y + rng() * (bh - 3), 18 + rng() * 38, 1.5);
    }
  }

  cachedClapboard = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedClapboard;
}

/**
 * Weathered corrugated sheet metal & slate roof texture.
 */
export function createCorrugatedRoofTexture(): THREE.CanvasTexture {
  if (cachedCorrugatedRoof) return cachedCorrugatedRoof;

  const size = 256;
  const rng = createRng(7451);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#48566a';
  ctx.fillRect(0, 0, size, size);

  const ribW = 12;
  for (let x = 0; x < size; x += ribW) {
    const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, '#323e4f');
    grad.addColorStop(0.35, '#6b7d96');
    grad.addColorStop(0.55, '#8094b0');
    grad.addColorStop(1, '#2b3545');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, ribW, size);
  }

  ctx.fillStyle = 'rgba(18, 24, 34, 0.52)';
  ctx.fillRect(0, 84, size, 3);
  ctx.fillRect(0, 172, size, 3);

  for (let i = 0; i < 34; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 30;
    const isRust = rng() > 0.42;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, isRust ? 'rgba(148, 82, 48, 0.34)' : 'rgba(30, 40, 56, 0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  cachedCorrugatedRoof = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedCorrugatedRoof;
}

/**
 * Warm hardwood interior floor texture for enterable building interiors.
 */
export function createInteriorFloorTexture(): THREE.CanvasTexture {
  if (cachedInteriorFloor) return cachedInteriorFloor;

  const size = 256;
  const rng = createRng(9127);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#524234';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const splitX = Math.floor(((r * 97) % 180) + 38);
    const segments = [
      [0, splitX],
      [splitX, size],
    ];
    for (const [x0, x1] of segments) {
      const shift = Math.floor((rng() - 0.5) * 20);
      ctx.fillStyle = `rgb(${98 + shift}, ${79 + Math.floor(shift * 0.8)}, ${61 + Math.floor(shift * 0.65)})`;
      ctx.fillRect(x0 + 1, y + 1, x1 - x0 - 2, rowH - 2);

      ctx.strokeStyle = 'rgba(38, 26, 16, 0.24)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 4; g++) {
        const gy = y + 4 + rng() * (rowH - 8);
        ctx.beginPath();
        ctx.moveTo(x0 + 2, gy);
        ctx.lineTo(x1 - 2, gy + (rng() - 0.5) * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#261d16';
    ctx.fillRect(0, y, size, 1.5);
    ctx.fillRect(splitX, y, 1.5, rowH);
  }

  cachedInteriorFloor = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedInteriorFloor;
}

/**
 * Stylized overlapping emerald foliage texture.
 */
export function createFoliageTexture(): THREE.CanvasTexture {
  if (cachedFoliage) return cachedFoliage;

  const size = 256;
  const rng = createRng(5503);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#1f3b2b';
  ctx.fillRect(0, 0, size, size);

  const leafPalette = ['#274b35', '#315d41', '#3d7250', '#2b5239', '#49855e'];
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 5 + rng() * 9;
    const ry = 3 + rng() * 5;
    const ang = rng() * Math.PI * 2;
    const col = leafPalette[Math.floor(rng() * leafPalette.length)];

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    if (rng() > 0.62) {
      ctx.strokeStyle = 'rgba(154, 212, 174, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.6, 0);
      ctx.lineTo(rx * 0.7, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  cachedFoliage = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedFoliage;
}

/**
 * Weathered rusted dark-teal steel texture.
 */
export function createRustedSteelTexture(): THREE.CanvasTexture {
  if (cachedRustedSteel) return cachedRustedSteel;

  const size = 256;
  const rng = createRng(7719);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#38525c';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 70; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 12 + rng() * 34;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rng() > 0.5 ? 'rgba(84, 118, 132, 0.28)' : 'rgba(30, 44, 54, 0.26)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 34; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rw = 8 + rng() * 24;
    const rh = 12 + rng() * 44;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, Math.max(rw, rh));
    grad.addColorStop(0, 'rgba(154, 78, 42, 0.54)');
    grad.addColorStop(0.55, 'rgba(112, 56, 32, 0.28)');
    grad.addColorStop(1, 'rgba(112, 56, 32, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - rw, y - rh, rw * 2, rh * 2);
  }

  ctx.strokeStyle = 'rgba(190, 214, 226, 0.26)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (rng() - 0.5) * 28, sy + (rng() - 0.5) * 16);
    ctx.stroke();
  }

  cachedRustedSteel = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedRustedSteel;
}

/**
 * Transparent diagonal metallic chain-link fence texture.
 */
export function createChainlinkTexture(): THREE.CanvasTexture {
  if (cachedChainlink) return cachedChainlink;

  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const step = 16;

  ctx.strokeStyle = 'rgba(148, 170, 194, 0.92)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = -size; i <= size * 2; i += step) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(224, 240, 255, 0.72)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  for (let i = -size; i <= size * 2; i += step) {
    ctx.moveTo(i - 0.7, 0);
    ctx.lineTo(i + size - 0.7, size);
    ctx.moveTo(i + size + 0.7, 0);
    ctx.lineTo(i + 0.7, size);
  }
  ctx.stroke();

  ctx.fillStyle = 'rgba(192, 214, 238, 0.95)';
  for (let x = 0; x < size; x += step / 2) {
    for (let y = 0; y < size; y += step / 2) {
      if ((x / (step / 2) + y / (step / 2)) % 2 === 0) {
        ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
      }
    }
  }

  cachedChainlink = configureTiling(new THREE.CanvasTexture(canvas), true, 3, 2);
  return cachedChainlink;
}

/**
 * Crisp dark tactical blueprint grid texture.
 */
export function createBlueprintGridTexture(): THREE.CanvasTexture {
  if (cachedBlueprintGrid) return cachedBlueprintGrid;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#152238';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let p = 0; p <= size; p += 32) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(125, 211, 252, 0.38)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let p = 0; p <= size; p += 128) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(74, 222, 128, 0.62)';
  ctx.lineWidth = 1.5;
  for (const ix of [0, 128]) {
    for (const iy of [0, 128]) {
      ctx.beginPath();
      ctx.moveTo(ix - 5, iy + 0.5);
      ctx.lineTo(ix + 6, iy + 0.5);
      ctx.moveTo(ix + 0.5, iy - 5);
      ctx.lineTo(ix + 0.5, iy + 6);
      ctx.stroke();
    }
  }

  cachedBlueprintGrid = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedBlueprintGrid;
}

let cachedCelFlame: THREE.CanvasTexture | null = null;
let cachedInkSmoke: THREE.CanvasTexture | null = null;
let cachedStencilMark: THREE.CanvasTexture | null = null;

/**
 * Stylized graphic-novel 3-tone cel flame tongue with crisp dark ink outline.
 * Replaces flat orange pyramid cones with bold Borderlands-style animated fire planes!
 */
export function createCelFlameTexture(): THREE.CanvasTexture {
  if (cachedCelFlame) return cachedCelFlame;
  const [canvas, ctx] = makeCanvas(128, 192);
  ctx.clearRect(0, 0, 128, 192);

  // Outer inked flame silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(64, 184);
  ctx.bezierCurveTo(18, 178, 8, 118, 30, 82);
  ctx.quadraticCurveTo(44, 62, 42, 38);
  ctx.quadraticCurveTo(64, 60, 74, 10);
  ctx.quadraticCurveTo(106, 56, 98, 92);
  ctx.bezierCurveTo(122, 122, 108, 180, 64, 184);
  ctx.closePath();
  ctx.fillStyle = '#ea580c';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#180d0b';
  ctx.stroke();

  // Mid golden comic tongue
  ctx.beginPath();
  ctx.moveTo(64, 176);
  ctx.bezierCurveTo(32, 170, 26, 126, 46, 94);
  ctx.quadraticCurveTo(62, 70, 68, 42);
  ctx.quadraticCurveTo(86, 78, 86, 104);
  ctx.bezierCurveTo(102, 128, 92, 172, 64, 176);
  ctx.closePath();
  ctx.fillStyle = '#facc15';
  ctx.fill();

  // White-hot cel core
  ctx.beginPath();
  ctx.moveTo(64, 168);
  ctx.bezierCurveTo(46, 164, 44, 134, 58, 114);
  ctx.quadraticCurveTo(66, 98, 70, 84);
  ctx.quadraticCurveTo(80, 114, 78, 136);
  ctx.bezierCurveTo(82, 152, 76, 166, 64, 168);
  ctx.closePath();
  ctx.fillStyle = '#fef9c3';
  ctx.fill();

  // Bold comic ink speed streaks inside the fire
  ctx.strokeStyle = 'rgba(24, 13, 11, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(36, 132);
  ctx.quadraticCurveTo(34, 106, 46, 86);
  ctx.moveTo(92, 134);
  ctx.quadraticCurveTo(96, 110, 84, 92);
  ctx.stroke();
  ctx.restore();

  cachedCelFlame = new THREE.CanvasTexture(canvas);
  cachedCelFlame.colorSpace = THREE.SRGBColorSpace;
  cachedCelFlame.needsUpdate = true;
  return cachedCelFlame;
}

/**
 * Graphic-novel billowy ink-rimmed smoke puff texture.
 */
export function createInkSmokeTexture(): THREE.CanvasTexture {
  if (cachedInkSmoke) return cachedInkSmoke;
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);

  const puffs: Array<[number, number, number]> = [
    [64, 68, 34],
    [40, 74, 24],
    [88, 72, 26],
    [52, 46, 26],
    [76, 48, 22],
  ];
  ctx.fillStyle = '#0d1117';
  for (const [x, y, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#334155';
  for (const [x, y, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#475569';
  for (const [x, y, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x - 4, y - 5, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  cachedInkSmoke = new THREE.CanvasTexture(canvas);
  cachedInkSmoke.colorSpace = THREE.SRGBColorSpace;
  cachedInkSmoke.needsUpdate = true;
  return cachedInkSmoke;
}

/**
 * Military bay stencil + yellow/black hazard chevron sign decal texture.
 */
export function createStencilOverlayTexture(): THREE.CanvasTexture {
  if (cachedStencilMark) return cachedStencilMark;
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 128);

  // Bold industrial hazard chevron strip
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 92, 256, 36);
  ctx.clip();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 92, 256, 36);
  ctx.fillStyle = '#0f172a';
  for (let x = -40; x < 300; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 92);
    ctx.lineTo(x + 18, 92);
    ctx.lineTo(x - 4, 128);
    ctx.lineTo(x - 22, 128);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = '#0b1120';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 122);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SEC-02', 128, 48);

  // Comic ink cross-hatching corner marks
  ctx.strokeStyle = 'rgba(11, 17, 32, 0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(10 + i * 8, 10);
    ctx.lineTo(4 + i * 8, 28);
    ctx.stroke();
  }

  cachedStencilMark = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedStencilMark;
}

