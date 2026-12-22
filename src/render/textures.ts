import * as THREE from 'three';

export interface WetAsphaltTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedWetAsphalt: WetAsphaltTextureSet | null = null;
let cachedWoodPlank: THREE.CanvasTexture | null = null;
let cachedConcrete: THREE.CanvasTexture | null = null;
let cachedChainlink: THREE.CanvasTexture | null = null;
let cachedBlueprintGrid: THREE.CanvasTexture | null = null;
let cachedClapboard: THREE.CanvasTexture | null = null;
let cachedCorrugatedRoof: THREE.CanvasTexture | null = null;
let cachedInteriorFloor: THREE.CanvasTexture | null = null;
let cachedFoliage: THREE.CanvasTexture | null = null;
let cachedRustedSteel: THREE.CanvasTexture | null = null;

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
 * NO artificial repeating bright ovals!) so golden-amber flashlights and
 * cool moonlight softly shimmer across the wet street like 01_scout_lighting_keyart.jpg.
 */
export function createWetAsphaltTextures(): WetAsphaltTextureSet {
  if (cachedWetAsphalt) return cachedWetAsphalt;

  const size = 512;
  const rng = createRng(4109);

  const [colorCanvas, cCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  const nLow = createPeriodicNoise(4, 101);
  const nMid = createPeriodicNoise(9, 207);
  const nHigh = createPeriodicNoise(20, 313);
  const nFine = createPeriodicNoise(48, 419);

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Multi-octave organic moisture field (seamless across tile edges)
      const fbm = nLow(u, v) * 0.52 + nMid(u, v) * 0.30 + nHigh(u, v) * 0.14 + nFine(u, v) * 0.04;
      const grain = nFine(u * 2.0, v * 2.0) * 0.65 + (rng() - 0.5) * 0.35;

      // Smooth organic wet patches: wetness 0..1 without hard oval rims
      const wetness = Math.max(0, Math.min(1, (fbm - 0.42) * 2.6));
      const smoothWet = wetness * wetness * (3 - 2 * wetness);

      // Roughness strictly in organic 0.34..0.76 range (87..194)
      const roughVal = Math.round((0.76 - smoothWet * 0.42 + (grain - 0.5) * 0.08) * 255);
      const clampedR = Math.max(82, Math.min(204, roughVal));

      // Twilight rain-soaked slate asphalt (#283446 dry -> #1b2638 wet)
      const baseR = 44 - smoothWet * 13 + (grain - 0.5) * 14;
      const baseG = 54 - smoothWet * 12 + (grain - 0.5) * 14;
      const baseB = 71 - smoothWet * 10 + (grain - 0.5) * 16;

      cImg.data[idx] = Math.max(16, Math.min(95, Math.round(baseR)));
      cImg.data[idx + 1] = Math.max(22, Math.min(110, Math.round(baseG)));
      cImg.data[idx + 2] = Math.max(32, Math.min(132, Math.round(baseB)));
      cImg.data[idx + 3] = 255;

      rImg.data[idx] = clampedR;
      rImg.data[idx + 1] = clampedR;
      rImg.data[idx + 2] = clampedR;
      rImg.data[idx + 3] = 255;

      // Damp water flattens fine asphalt pebble bump gently
      const bumpHeight = 128 + (grain - 0.5) * 58 * (1 - smoothWet * 0.68);
      const clampedB = Math.max(40, Math.min(220, Math.round(bumpHeight)));
      bImg.data[idx] = clampedB;
      bImg.data[idx + 1] = clampedB;
      bImg.data[idx + 2] = clampedB;
      bImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle paved road joint seams & weathered hairline cracks
  cCtx.strokeStyle = 'rgba(14, 20, 30, 0.42)';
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

  cachedWetAsphalt = { map, roughnessMap, bumpMap };
  return cachedWetAsphalt;
}

/**
 * Handcrafted weathered wood plank texture matching the barricades & watchtower
 * in 01_scout_lighting_keyart.jpg (rich grain, rain rot, splinter cracks, nail heads).
 */
export function createWoodPlankTexture(): THREE.CanvasTexture {
  if (cachedWoodPlank) return cachedWoodPlank;

  const size = 256;
  const rng = createRng(8821);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#5c432d';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 6;
  const plankW = size / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const x = i * plankW;
    const toneShift = Math.floor((rng() - 0.5) * 32);
    const r = 114 + toneShift;
    const g = 84 + Math.floor(toneShift * 0.78);
    const b = 56 + Math.floor(toneShift * 0.56);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(x + 1, 0, plankW - 2, size);

    // Subtle painterly top highlight & bottom rain-damp stain
    const topLight = ctx.createLinearGradient(0, 0, 0, 44);
    topLight.addColorStop(0, 'rgba(182, 148, 108, 0.22)');
    topLight.addColorStop(1, 'rgba(182, 148, 108, 0)');
    ctx.fillStyle = topLight;
    ctx.fillRect(x + 1, 0, plankW - 2, 44);

    const rotGrad = ctx.createLinearGradient(0, size * 0.62, 0, size);
    rotGrad.addColorStop(0, 'rgba(24, 18, 12, 0)');
    rotGrad.addColorStop(1, 'rgba(22, 16, 12, 0.44)');
    ctx.fillStyle = rotGrad;
    ctx.fillRect(x + 1, size * 0.62, plankW - 2, size * 0.38);

    // Expressive vertical wood grain streaks
    for (let gLine = 0; gLine < 20; gLine++) {
      const gx = x + 3 + rng() * (plankW - 6);
      ctx.strokeStyle = rng() > 0.45 ? 'rgba(38, 24, 12, 0.30)' : 'rgba(164, 130, 92, 0.20)';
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

    // Occasional dark wood knot
    if (rng() > 0.5) {
      ctx.fillStyle = 'rgba(42, 26, 14, 0.55)';
      ctx.beginPath();
      ctx.ellipse(x + plankW * (0.3 + rng() * 0.4), 48 + rng() * 160, 4, 9, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plank seam
    ctx.fillStyle = '#1f150d';
    ctx.fillRect(x, 0, 2, size);

    // Nail heads near crossbars
    ctx.fillStyle = '#2d323a';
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
 * Stylized painterly weathered concrete & masonry texture with form lines and rain grime.
 */
export function createConcreteTexture(): THREE.CanvasTexture {
  if (cachedConcrete) return cachedConcrete;

  const size = 256;
  const rng = createRng(3317);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#6c7787';
  ctx.fillRect(0, 0, size, size);

  // Painterly weathered patches
  for (let i = 0; i < 110; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 42;
    const light = rng() > 0.48;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, light ? 'rgba(154, 168, 186, 0.19)' : 'rgba(42, 52, 66, 0.24)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Concrete panel joints
  ctx.strokeStyle = 'rgba(28, 36, 48, 0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  // Vertical rain-streak grime drips from top ledge
  for (let i = 0; i < 18; i++) {
    const dx = rng() * size;
    const len = 32 + rng() * 96;
    const drip = ctx.createLinearGradient(dx, 0, dx, len);
    drip.addColorStop(0, 'rgba(22, 30, 42, 0.44)');
    drip.addColorStop(1, 'rgba(22, 30, 42, 0)');
    ctx.fillStyle = drip;
    ctx.fillRect(dx, 0, 3 + rng() * 5, len);
  }

  // Splash grime along bottom
  const botGrime = ctx.createLinearGradient(0, size - 56, 0, size);
  botGrime.addColorStop(0, 'rgba(22, 28, 36, 0)');
  botGrime.addColorStop(1, 'rgba(20, 26, 34, 0.52)');
  ctx.fillStyle = botGrime;
  ctx.fillRect(0, size - 56, size, 56);

  // Fine masonry grain
  for (let i = 0; i < 2600; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const v = 86 + Math.floor(rng() * 58);
    ctx.fillStyle = `rgba(${v}, ${v + 6}, ${v + 14}, 0.24)`;
    ctx.fillRect(x, y, 1, 1);
  }

  cachedConcrete = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedConcrete;
}

/**
 * Suburban horizontal clapboard siding texture matching the houses in 01_scout_lighting_keyart.jpg.
 */
export function createClapboardSidingTexture(): THREE.CanvasTexture {
  if (cachedClapboard) return cachedClapboard;

  const size = 256;
  const rng = createRng(6211);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#5c6b7d';
  ctx.fillRect(0, 0, size, size);

  const boardCount = 10;
  const bh = size / boardCount;

  for (let i = 0; i < boardCount; i++) {
    const y = i * bh;
    const shift = Math.floor((rng() - 0.5) * 14);
    const grad = ctx.createLinearGradient(0, y, 0, y + bh);
    grad.addColorStop(0, `rgb(${98 + shift}, ${112 + shift}, ${128 + shift})`);
    grad.addColorStop(0.84, `rgb(${78 + shift}, ${90 + shift}, ${106 + shift})`);
    grad.addColorStop(1, `rgb(${44 + shift}, ${52 + shift}, ${64 + shift})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, size, bh);

    // Crisp underside clapboard lap shadow
    ctx.fillStyle = 'rgba(18, 24, 34, 0.65)';
    ctx.fillRect(0, y + bh - 2, size, 2);

    // Subtle paint weather grain
    for (let s = 0; s < 10; s++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(180, 196, 214, 0.08)' : 'rgba(24, 32, 44, 0.12)';
      ctx.fillRect(rng() * size, y + rng() * (bh - 3), 18 + rng() * 38, 1.5);
    }
  }

  // Subtle vertical rain stains
  for (let i = 0; i < 14; i++) {
    const rx = rng() * size;
    const stain = ctx.createLinearGradient(0, 0, 0, size);
    stain.addColorStop(0, 'rgba(20, 28, 38, 0.24)');
    stain.addColorStop(0.5, 'rgba(20, 28, 38, 0.08)');
    stain.addColorStop(1, 'rgba(20, 28, 38, 0.30)');
    ctx.fillStyle = stain;
    ctx.fillRect(rx, 0, 4 + rng() * 8, size);
  }

  cachedClapboard = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedClapboard;
}

/**
 * Weathered corrugated sheet metal & slate roof texture matching 02_heist_blueprint_view.jpg.
 */
export function createCorrugatedRoofTexture(): THREE.CanvasTexture {
  if (cachedCorrugatedRoof) return cachedCorrugatedRoof;

  const size = 256;
  const rng = createRng(7451);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#3b4656';
  ctx.fillRect(0, 0, size, size);

  // Corrugated vertical ribs
  const ribW = 12;
  for (let x = 0; x < size; x += ribW) {
    const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, '#27303d');
    grad.addColorStop(0.35, '#59687d');
    grad.addColorStop(0.55, '#6b7c94');
    grad.addColorStop(1, '#222a36');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, ribW, size);
  }

  // Horizontal overlapping roof panel seams
  ctx.fillStyle = 'rgba(14, 18, 26, 0.58)';
  ctx.fillRect(0, 84, size, 3);
  ctx.fillRect(0, 172, size, 3);

  // Painterly rust patches & rain mottling
  for (let i = 0; i < 36; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 30;
    const isRust = rng() > 0.42;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, isRust ? 'rgba(132, 72, 42, 0.34)' : 'rgba(24, 32, 44, 0.32)');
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
 * Warm-dark interior hardwood / worn linoleum tile floor for enterable building interiors.
 */
export function createInteriorFloorTexture(): THREE.CanvasTexture {
  if (cachedInteriorFloor) return cachedInteriorFloor;

  const size = 256;
  const rng = createRng(9127);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#3f342a';
  ctx.fillRect(0, 0, size, size);

  // Staggered worn dark hardwood planks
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
      ctx.fillStyle = `rgb(${78 + shift}, ${63 + Math.floor(shift * 0.8)}, ${49 + Math.floor(shift * 0.65)})`;
      ctx.fillRect(x0 + 1, y + 1, x1 - x0 - 2, rowH - 2);

      // Grain lines
      ctx.strokeStyle = 'rgba(32, 22, 14, 0.24)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 4; g++) {
        const gy = y + 4 + rng() * (rowH - 8);
        ctx.beginPath();
        ctx.moveTo(x0 + 2, gy);
        ctx.lineTo(x1 - 2, gy + (rng() - 0.5) * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#1e1712';
    ctx.fillRect(0, y, size, 1.5);
    ctx.fillRect(splitX, y, 1.5, rowH);
  }

  cachedInteriorFloor = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedInteriorFloor;
}

/**
 * Stylized overlapping dark-emerald foliage texture matching the lush hedge in 01_scout_lighting_keyart.jpg.
 */
export function createFoliageTexture(): THREE.CanvasTexture {
  if (cachedFoliage) return cachedFoliage;

  const size = 256;
  const rng = createRng(5503);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#172b20';
  ctx.fillRect(0, 0, size, size);

  // Layered stylized angled leaves with cool moonlit rim tips
  const leafPalette = ['#1f3a29', '#284a34', '#315b3e', '#22402d', '#3a6849'];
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

    // Subtle moonlit specular tip on upper leaves
    if (rng() > 0.65) {
      ctx.strokeStyle = 'rgba(132, 186, 152, 0.36)';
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
 * Weathered rusted dark-teal steel texture matching the dumpster in 01_scout_lighting_keyart.jpg.
 */
export function createRustedSteelTexture(): THREE.CanvasTexture {
  if (cachedRustedSteel) return cachedRustedSteel;

  const size = 256;
  const rng = createRng(7719);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#2c4149';
  ctx.fillRect(0, 0, size, size);

  // Subtle painted metal variation
  for (let i = 0; i < 70; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 12 + rng() * 34;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rng() > 0.5 ? 'rgba(66, 94, 106, 0.25)' : 'rgba(24, 34, 42, 0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Painterly orange-brown rust streaks & patches
  for (let i = 0; i < 34; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rw = 8 + rng() * 24;
    const rh = 12 + rng() * 44;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, Math.max(rw, rh));
    grad.addColorStop(0, 'rgba(138, 68, 36, 0.56)');
    grad.addColorStop(0.55, 'rgba(98, 48, 28, 0.30)');
    grad.addColorStop(1, 'rgba(98, 48, 28, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - rw, y - rh, rw * 2, rh * 2);
  }

  // Scratches & rivet lines
  ctx.strokeStyle = 'rgba(170, 194, 206, 0.24)';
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
 * Transparent diagonal metallic chain-link fence texture (alpha + weathered wire highlights).
 */
export function createChainlinkTexture(): THREE.CanvasTexture {
  if (cachedChainlink) return cachedChainlink;

  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const step = 16;

  // Dark metallic wire core
  ctx.strokeStyle = 'rgba(128, 148, 170, 0.90)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = -size; i <= size * 2; i += step) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
  }
  ctx.stroke();

  // Moonlit specular wire highlight
  ctx.strokeStyle = 'rgba(214, 234, 255, 0.68)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  for (let i = -size; i <= size * 2; i += step) {
    ctx.moveTo(i - 0.7, 0);
    ctx.lineTo(i + size - 0.7, size);
    ctx.moveTo(i + size + 0.7, 0);
    ctx.lineTo(i + 0.7, size);
  }
  ctx.stroke();

  // Intersecting twist knots
  ctx.fillStyle = 'rgba(176, 198, 222, 0.94)';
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

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let p = 0; p <= size; p += 32) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(125, 211, 252, 0.36)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let p = 0; p <= size; p += 128) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(74, 222, 128, 0.58)';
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
