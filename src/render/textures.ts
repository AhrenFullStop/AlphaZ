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

/** Deterministic seeded PRNG (Mulberry32) so procedural textures look consistent every run. */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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

function configureTiling(tex: THREE.CanvasTexture, isColor: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rain-slick nocturnal asphalt with glossy low-roughness puddles (~0.12)
 * contrasted against damp aggregate concrete/asphalt (~0.78) so dynamic
 * flashlights and watchtower floodlights bounce vividly across wet pavement.
 */
export function createWetAsphaltTextures(): WetAsphaltTextureSet {
  if (cachedWetAsphalt) return cachedWetAsphalt;

  const size = 512;
  const rng = createRng(4109);

  const [colorCanvas, cCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  // Base damp asphalt color (#171e2b -> cool rain-soaked slate)
  cCtx.fillStyle = '#19212f';
  cCtx.fillRect(0, 0, size, size);

  // Base damp roughness (~0.78 -> ~199/255)
  rCtx.fillStyle = 'rgb(200, 200, 200)';
  rCtx.fillRect(0, 0, size, size);

  // Base neutral bump
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  // Subtle tileable asphalt mottling
  for (let i = 0; i < 120; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 18 + rng() * 54;
    const dark = rng() > 0.5;
    const cVal = dark ? 'rgba(12, 16, 26, 0.22)' : 'rgba(42, 54, 72, 0.16)';
    const rVal = dark ? 'rgba(168, 168, 168, 0.28)' : 'rgba(222, 222, 222, 0.22)';

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const gx = x + ox;
        const gy = y + oy;
        if (gx + rad < 0 || gx - rad > size || gy + rad < 0 || gy - rad > size) continue;

        const cg = cCtx.createRadialGradient(gx, gy, 0, gx, gy, rad);
        cg.addColorStop(0, cVal);
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        cCtx.fillStyle = cg;
        cCtx.beginPath();
        cCtx.arc(gx, gy, rad, 0, Math.PI * 2);
        cCtx.fill();

        const rg = rCtx.createRadialGradient(gx, gy, 0, gx, gy, rad);
        rg.addColorStop(0, rVal);
        rg.addColorStop(1, 'rgba(200,200,200,0)');
        rCtx.fillStyle = rg;
        rCtx.beginPath();
        rCtx.arc(gx, gy, rad, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  // Fine asphalt aggregate speckles (color + bump)
  for (let i = 0; i < 9500; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const sz = rng() > 0.85 ? 2 : 1;
    const shade = 22 + Math.floor(rng() * 38);
    cCtx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 15})`;
    cCtx.fillRect(x, y, sz, sz);

    const bShade = 92 + Math.floor(rng() * 76);
    bCtx.fillStyle = `rgb(${bShade}, ${bShade}, ${bShade})`;
    bCtx.fillRect(x, y, sz, sz);
  }

  // Hairline pavement cracks
  cCtx.strokeStyle = 'rgba(7, 10, 16, 0.65)';
  bCtx.strokeStyle = 'rgba(42, 42, 42, 0.75)';
  for (let c = 0; c < 11; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    let angle = rng() * Math.PI * 2;
    const segs = 7 + Math.floor(rng() * 10);
    cCtx.lineWidth = 0.8 + rng() * 1.1;
    bCtx.lineWidth = 1.4;
    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < segs; s++) {
      angle += (rng() - 0.5) * 0.9;
      cx += Math.cos(angle) * (10 + rng() * 16);
      cy += Math.sin(angle) * (10 + rng() * 16);
      cCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // Glossy rain puddles: multi-lobed organic pools with roughness ~0.12 (rgb ~31)
  const puddleCenters: Array<{ x: number; y: number; rx: number; ry: number; rot: number }> = [
    { x: 118, y: 126, rx: 68, ry: 42, rot: 0.35 },
    { x: 356, y: 158, rx: 82, ry: 48, rot: -0.4 },
    { x: 242, y: 348, rx: 94, ry: 52, rot: 0.22 },
    { x: 432, y: 404, rx: 62, ry: 40, rot: -0.65 },
    { x: 76, y: 392, rx: 56, ry: 34, rot: 0.8 },
  ];

  for (const p of puddleCenters) {
    const drawPuddleWrapped = (dx: number, dy: number) => {
      const px = p.x + dx;
      const py = p.y + dy;
      if (px + p.rx * 1.6 < 0 || px - p.rx * 1.6 > size || py + p.ry * 1.6 < 0 || py - p.ry * 1.6 > size) {
        return;
      }

      // Soft feathered rain-damp sheen (organic roughness ~0.38 -> ~0.78, avoids harsh specular rings)
      rCtx.save();
      rCtx.translate(px, py);
      rCtx.rotate(p.rot);
      rCtx.scale(1, p.ry / p.rx);
      const haloGrad = rCtx.createRadialGradient(0, 0, p.rx * 0.08, 0, 0, p.rx * 1.25);
      haloGrad.addColorStop(0, 'rgba(98, 98, 98, 0.78)');
      haloGrad.addColorStop(0.55, 'rgba(138, 138, 138, 0.55)');
      haloGrad.addColorStop(1, 'rgba(200, 200, 200, 0)');
      rCtx.fillStyle = haloGrad;
      rCtx.beginPath();
      rCtx.arc(0, 0, p.rx * 1.25, 0, Math.PI * 2);
      rCtx.fill();

      // Secondary feathered organic lobe
      const lobeGrad = rCtx.createRadialGradient(
        p.rx * 0.34,
        p.rx * 0.14,
        p.rx * 0.05,
        p.rx * 0.34,
        p.rx * 0.14,
        p.rx * 0.62
      );
      lobeGrad.addColorStop(0, 'rgba(104, 104, 104, 0.72)');
      lobeGrad.addColorStop(1, 'rgba(200, 200, 200, 0)');
      rCtx.fillStyle = lobeGrad;
      rCtx.beginPath();
      rCtx.arc(p.rx * 0.34, p.rx * 0.14, p.rx * 0.62, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();

      // Puddle darkens and cools the asphalt slightly (wet water film look)
      cCtx.save();
      cCtx.translate(px, py);
      cCtx.rotate(p.rot);
      cCtx.scale(1, p.ry / p.rx);
      const colGrad = cCtx.createRadialGradient(0, 0, p.rx * 0.1, 0, 0, p.rx * 1.15);
      colGrad.addColorStop(0, 'rgba(10, 17, 30, 0.55)');
      colGrad.addColorStop(0.7, 'rgba(13, 21, 36, 0.32)');
      colGrad.addColorStop(1, 'rgba(13, 21, 36, 0)');
      cCtx.fillStyle = colGrad;
      cCtx.beginPath();
      cCtx.arc(0, 0, p.rx * 1.15, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();

      // Smooth flat bump inside water pool
      bCtx.save();
      bCtx.translate(px, py);
      bCtx.rotate(p.rot);
      bCtx.scale(1, p.ry / p.rx);
      const bGrad = bCtx.createRadialGradient(0, 0, p.rx * 0.4, 0, 0, p.rx * 1.05);
      bGrad.addColorStop(0, 'rgba(128, 128, 128, 0.96)');
      bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
      bCtx.fillStyle = bGrad;
      bCtx.beginPath();
      bCtx.arc(0, 0, p.rx * 1.05, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    };

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        drawPuddleWrapped(ox, oy);
      }
    }
  }

  const map = configureTiling(new THREE.CanvasTexture(colorCanvas), true);
  const roughnessMap = configureTiling(new THREE.CanvasTexture(roughCanvas), false);
  const bumpMap = configureTiling(new THREE.CanvasTexture(bumpCanvas), false);

  cachedWetAsphalt = { map, roughnessMap, bumpMap };
  return cachedWetAsphalt;
}

/**
 * Weathered broken wood plank texture for destructible wooden barricades, crates, and watchtowers.
 */
export function createWoodPlankTexture(): THREE.CanvasTexture {
  if (cachedWoodPlank) return cachedWoodPlank;

  const size = 256;
  const rng = createRng(8821);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#4e3926';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 6;
  const plankW = size / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const x = i * plankW;
    const toneShift = Math.floor((rng() - 0.5) * 26);
    const r = 92 + toneShift;
    const g = 67 + Math.floor(toneShift * 0.78);
    const b = 45 + Math.floor(toneShift * 0.55);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(x + 1, 0, plankW - 2, size);

    // Subtle rain-rot gradient near bottom
    const rotGrad = ctx.createLinearGradient(0, size * 0.65, 0, size);
    rotGrad.addColorStop(0, 'rgba(20, 15, 10, 0)');
    rotGrad.addColorStop(1, 'rgba(18, 14, 10, 0.45)');
    ctx.fillStyle = rotGrad;
    ctx.fillRect(x + 1, size * 0.65, plankW - 2, size * 0.35);

    // Vertical wood grain streaks
    for (let gLine = 0; gLine < 18; gLine++) {
      const gx = x + 3 + rng() * (plankW - 6);
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(34, 22, 12, 0.28)' : 'rgba(138, 108, 76, 0.18)';
      ctx.lineWidth = 0.8 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(
        gx + (rng() - 0.5) * 5,
        size * 0.33,
        gx + (rng() - 0.5) * 5,
        size * 0.66,
        gx + (rng() - 0.5) * 3,
        size
      );
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = '#1b120b';
    ctx.fillRect(x, 0, 2, size);

    // Occasional horizontal splinter crack
    if (rng() > 0.35) {
      const cy = 40 + rng() * (size - 80);
      ctx.strokeStyle = 'rgba(20, 12, 6, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 2, cy);
      ctx.lineTo(x + plankW * 0.5, cy + (rng() - 0.5) * 14);
      ctx.lineTo(x + plankW - 2, cy + (rng() - 0.5) * 10);
      ctx.stroke();
    }

    // Nail heads near top & bottom crossbars
    ctx.fillStyle = '#26292e';
    for (const ny of [26, size - 28]) {
      ctx.beginPath();
      ctx.arc(x + plankW * 0.3, ny, 2.1, 0, Math.PI * 2);
      ctx.arc(x + plankW * 0.7, ny, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Diagonal weathered brace smudge
  ctx.strokeStyle = 'rgba(32, 22, 14, 0.25)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.8);
  ctx.lineTo(size, size * 0.22);
  ctx.stroke();

  cachedWoodPlank = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedWoodPlank;
}

/**
 * Stylized painterly concrete with panel seams, subtle weathering, and rain grime.
 */
export function createConcreteTexture(): THREE.CanvasTexture {
  if (cachedConcrete) return cachedConcrete;

  const size = 256;
  const rng = createRng(3317);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#5b6472';
  ctx.fillRect(0, 0, size, size);

  // Broad painterly tone patches
  for (let i = 0; i < 90; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 38;
    const light = rng() > 0.5;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, light ? 'rgba(130, 142, 158, 0.16)' : 'rgba(38, 45, 56, 0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle concrete panel lines
  ctx.strokeStyle = 'rgba(26, 32, 42, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  // Form tie holes
  ctx.fillStyle = 'rgba(28, 34, 44, 0.55)';
  for (const fx of [32, 96, 160, 224]) {
    for (const fy of [32, 160]) {
      ctx.beginPath();
      ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Rain drip grime from top & splash near bottom
  const topGrime = ctx.createLinearGradient(0, 0, 0, 48);
  topGrime.addColorStop(0, 'rgba(18, 24, 34, 0.42)');
  topGrime.addColorStop(1, 'rgba(18, 24, 34, 0)');
  ctx.fillStyle = topGrime;
  ctx.fillRect(0, 0, size, 48);

  const botGrime = ctx.createLinearGradient(0, size - 54, 0, size);
  botGrime.addColorStop(0, 'rgba(20, 25, 32, 0)');
  botGrime.addColorStop(1, 'rgba(16, 22, 28, 0.52)');
  ctx.fillStyle = botGrime;
  ctx.fillRect(0, size - 54, size, 54);

  // Subtle fine noise grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const v = 70 + Math.floor(rng() * 55);
    ctx.fillStyle = `rgba(${v}, ${v + 5}, ${v + 12}, 0.25)`;
    ctx.fillRect(x, y, 1, 1);
  }

  cachedConcrete = configureTiling(new THREE.CanvasTexture(canvas), true);
  return cachedConcrete;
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
  ctx.strokeStyle = 'rgba(110, 128, 148, 0.88)';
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
  ctx.strokeStyle = 'rgba(196, 222, 246, 0.62)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = -size; i <= size * 2; i += step) {
    ctx.moveTo(i - 0.7, 0);
    ctx.lineTo(i + size - 0.7, size);
    ctx.moveTo(i + size + 0.7, 0);
    ctx.lineTo(i + 0.7, size);
  }
  ctx.stroke();

  // Intersecting twist knots
  ctx.fillStyle = 'rgba(155, 175, 198, 0.92)';
  for (let x = 0; x < size; x += step / 2) {
    for (let y = 0; y < size; y += step / 2) {
      if (((x / (step / 2)) + (y / (step / 2))) % 2 === 0) {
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

  // Moonlit shadow base (#0F172A)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, size, size);

  // Minor grid lines (32px)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let p = 0; p <= size; p += 32) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  // Major grid lines (128px)
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let p = 0; p <= size; p += 128) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  // Tactical crosshairs at major intersections
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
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
