import * as THREE from 'three';
import type { BiomeTheme, LevelDef, WeatherTimeId } from '../../types';
import { createRustedSteelTexture, createStencilOverlayTexture } from '../textures';
import { addStylizedOutline, makeToonMat } from './shared';

/**
 * Multi-tier stylized pine forest + distant layered Firewatch mountain ridges
 * (replaces uniform single-cone rings while preserving shader invariance & zero PointLights).
 */
export function buildStylizedPineForest(
  envGroup: THREE.Group,
  mapWidth: number,
  mapDepth: number,
  bounds: LevelDef['compoundBounds'],
  weatherId: WeatherTimeId
): void {
  const halfW = mapWidth * 0.5;
  const halfD = mapDepth * 0.5;

  const isWarm = weatherId === 'golden_hour' || weatherId === 'amber_fog';
  const trunkMat = makeToonMat(0x2a1c14);
  const tier1Mat = makeToonMat(isWarm ? 0x1e3830 : 0x142c2a);
  const tier2Mat = makeToonMat(isWarm ? 0x284a3d : 0x1b3b36);
  const ridgeNearMat = new THREE.MeshBasicMaterial({
    color: weatherId === 'golden_hour' ? 0x3b2638 : weatherId === 'amber_fog' ? 0x4b4e47 : weatherId === 'neon_rain' ? 0x1b1838 : 0x0e192b,
    fog: false,
  });
  const ridgeFarMat = new THREE.MeshBasicMaterial({
    color: weatherId === 'golden_hour' ? 0x62364d : weatherId === 'amber_fog' ? 0x777368 : weatherId === 'neon_rain' ? 0x2b2050 : 0x15243b,
    fog: false,
  });

  // Layered distant Firewatch mountain silhouettes framing the entire horizon
  const peakCount = 22;
  for (let i = 0; i < peakCount; i++) {
    const a = (i / peakCount) * Math.PI * 2;
    const dist = Math.max(mapWidth, mapDepth) * 0.88 + (i % 3) * 14;
    const mh = 18 + ((i * 19) % 24);
    const mw = 28 + ((i * 13) % 20);
    const peak = new THREE.Mesh(
      new THREE.ConeGeometry(mw * 0.72, mh, 5),
      i % 2 === 0 ? ridgeNearMat : ridgeFarMat
    );
    peak.position.set(Math.cos(a) * dist, mh * 0.34 - 2, Math.sin(a) * dist);
    peak.rotation.y = i * 0.7;
    peak.name = '__no_outline__';
    envGroup.add(peak);
  }

  // Multi-tier conifer trees framing compound perimeter (clear of south approach road)
  const addTree = (x: number, z: number, scale: number, seed: number) => {
    if (x > bounds.minX - 2.5 && x < bounds.maxX + 2.5 && z > bounds.minZ - 2.5 && z < bounds.maxZ + 2.5) {
      return;
    }
    if (Math.abs(x) < 6.8 && z > bounds.maxZ - 1) return; // keep highway approach clear

    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 2.2 * scale, 6), trunkMat);
    trunk.position.y = 1.1 * scale;
    const lowCone = new THREE.Mesh(new THREE.ConeGeometry(1.75 * scale, 3.2 * scale, 7), tier1Mat);
    lowCone.position.y = 2.8 * scale;
    const midCone = new THREE.Mesh(new THREE.ConeGeometry(1.32 * scale, 2.7 * scale, 7), tier2Mat);
    midCone.position.y = 4.5 * scale;
    const topCone = new THREE.Mesh(new THREE.ConeGeometry(0.82 * scale, 2.1 * scale, 6), tier1Mat);
    topCone.position.y = 6.0 * scale;
    grp.add(trunk, lowCone, midCone, topCone);
    grp.rotation.y = seed * 1.1;
    envGroup.add(grp);
  };

  for (let i = 0; i < 48; i++) {
    const t = i / 48;
    const a = t * Math.PI * 2;
    const rx = halfW - 1.5 - (i % 3) * 3.2;
    const rz = halfD - 1.5 - ((i + 1) % 3) * 3.2;
    addTree(Math.cos(a) * rx, Math.sin(a) * rz, 0.85 + ((i * 7) % 5) * 0.16, i);
  }
}

/**
 * Unmistakable hero architectural landmarks per biome so every stronghold reads
 * instantly from the spawn approach (zero extra PointLights -> programsDelta === 0!).
 */
export function buildHeroBiomeLandmarks(
  envGroup: THREE.Group,
  biome: BiomeTheme,
  level: LevelDef
): void {
  const b = level.compoundBounds;
  const rustedMat = new THREE.MeshStandardMaterial({
    map: createRustedSteelTexture(),
    roughness: 0.72,
    metalness: 0.42,
  });
  const stencilMat = new THREE.MeshBasicMaterial({ map: createStencilOverlayTexture() });
  const steelMat = makeToonMat(0x475569);
  const concreteMat = makeToonMat(0x64748b);
  const hazardMat = makeToonMat(0xf59e0b);
  const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const pinkGlow = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
  const amberGlow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  // Stenciled sector sign flanking main compound entrance on all 6 strongholds
  if (!level.isStragglerHunt) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 0.18), stencilMat);
    sign.position.set(b.maxX - 4.5, 2.2, b.maxZ + 0.55);
    addStylizedOutline(sign, 0.02, 0x0b1120);
    envGroup.add(sign);
  }

  switch (biome) {
    case 'lumberyard': {
      // Towering Highway 9 Concrete Overpass spanning behind the yard + green exit gantry sign!
      const deckY = 10.5;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(level.mapWidth * 0.96, 1.4, 7.2), concreteMat);
      deck.position.set(0, deckY, b.minZ - 9.5);
      addStylizedOutline(deck, 0.03, 0x0b1120);
      envGroup.add(deck);
      for (const px of [-24, -8, 8, 24]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, deckY, 2.8), concreteMat);
        pier.position.set(px, deckY * 0.5, b.minZ - 9.5);
        addStylizedOutline(pier, 0.02, 0x0b1120);
        envGroup.add(pier);
      }
      const greenSign = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.6, 0.25), makeToonMat(0x166534));
      greenSign.position.set(-10, deckY + 2.8, b.minZ - 5.9);
      const signTrim = new THREE.Mesh(new THREE.BoxGeometry(10.9, 2.9, 0.15), makeToonMat(0xe2e8f0));
      signTrim.position.set(-10, deckY + 2.8, b.minZ - 6.05);
      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), steelMat);
      truss.position.set(-10, deckY + 0.6, b.minZ - 6.1);
      envGroup.add(greenSign, signTrim, truss);
      break;
    }

    case 'strip_mall': {
      // Neon Storefront Arcade flanking left & right + striped awnings + huge glowing marquee!
      for (const side of [-1, 1]) {
        const bx = side * (b.maxX + 6.5);
        const facade = new THREE.Mesh(new THREE.BoxGeometry(5.5, 8.8, b.maxZ - b.minZ - 4), makeToonMat(0x282144));
        facade.position.set(bx, 4.4, (b.minZ + b.maxZ) * 0.5);
        addStylizedOutline(facade, 0.03, 0x0b1120);
        envGroup.add(facade);

        // Dual vibrant neon bands along full storefront roofline
        const stripA = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.36, b.maxZ - b.minZ - 5), side < 0 ? pinkGlow : cyanGlow);
        stripA.position.set(bx - side * 2.85, 7.6, (b.minZ + b.maxZ) * 0.5);
        const stripB = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.28, b.maxZ - b.minZ - 5), side < 0 ? cyanGlow : pinkGlow);
        stripB.position.set(bx - side * 2.85, 6.7, (b.minZ + b.maxZ) * 0.5);
        envGroup.add(stripA, stripB);

        // Bold striped storefront awnings protruding over the sidewalk
        for (let z = b.minZ + 6; z < b.maxZ - 4; z += 11) {
          const awning = new THREE.Mesh(
            new THREE.BoxGeometry(2.8, 0.65, 7.2),
            makeToonMat((Math.round(z) % 2 === 0) ? 0xbe185d : 0x0e7490)
          );
          awning.position.set(bx - side * 3.6, 3.8, z);
          awning.rotation.z = side * 0.32;
          addStylizedOutline(awning, 0.02, 0x0b1120);
          envGroup.add(awning);
        }
      }
      // Tall retro roadside neon sign towering over the south approach!
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 12, 8), rustedMat);
      pole.position.set(b.minX - 4.5, 6, b.maxZ + 2);
      const marquee = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 0.7), makeToonMat(0x1f1938));
      marquee.position.set(b.minX - 4.5, 11.2, b.maxZ + 2);
      const mGlow = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.5, 0.8), pinkGlow);
      mGlow.position.set(b.minX - 4.5, 11.2, b.maxZ + 2);
      addStylizedOutline(marquee, 0.03, 0x0b1120);
      envGroup.add(pole, marquee, mGlow);
      break;
    }

    case 'suburban': {
      // Pinecrest Brick Estate Archway, hillside pergola & terracotta mansion facade!
      for (const sx of [-6.2, 6.2]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.4, 1.4), makeToonMat(0x8b4a3e));
        col.position.set(sx, 2.7, b.maxZ + 0.6);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.35, 1.85), makeToonMat(0xe2d5c4));
        cap.position.set(sx, 5.5, b.maxZ + 0.6);
        addStylizedOutline(col, 0.02, 0x0b1120);
        envGroup.add(col, cap);
      }
      const arch = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.9, 1.1), makeToonMat(0xe2d5c4));
      arch.position.set(0, 5.9, b.maxZ + 0.6);
      addStylizedOutline(arch, 0.025, 0x0b1120);
      envGroup.add(arch);

      // Decorative elevated hillside villa silhouettes framing north horizon
      for (const vx of [-20, 20]) {
        const villa = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 8), makeToonMat(0xd6c7b2));
        villa.position.set(vx, 3.8, b.minZ - 8.5);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 4.2, 4), makeToonMat(0x9a3412));
        roof.rotation.y = Math.PI * 0.25;
        roof.position.set(vx, 9.6, b.minZ - 8.5);
        addStylizedOutline(villa, 0.03, 0x0b1120);
        envGroup.add(villa, roof);
      }
      break;
    }

    case 'substation': {
      // Towering steel Tesla lattice gantries + glowing cyan insulators + overhead cables!
      const gantryXs = [-16, 0, 16];
      for (const gx of gantryXs) {
        const towerL = new THREE.Mesh(new THREE.BoxGeometry(1.0, 13.5, 1.0), steelMat);
        towerL.position.set(gx - 3.6, 6.75, b.minZ - 5.5);
        const towerR = towerL.clone();
        towerR.position.x = gx + 3.6;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.75, 0.9), steelMat);
        beam.position.set(gx, 12.6, b.minZ - 5.5);
        const beamLow = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.55, 0.7), steelMat);
        beamLow.position.set(gx, 8.8, b.minZ - 5.5);
        addStylizedOutline(beam, 0.025, 0x0b1120);
        envGroup.add(towerL, towerR, beam, beamLow);
        for (const ix of [-2.4, 0, 2.4]) {
          const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.15, 8), cyanGlow);
          ins.position.set(gx + ix, 11.7, b.minZ - 5.5);
          envGroup.add(ins);
        }
      }
      const cableGeo = new THREE.CylinderGeometry(0.06, 0.06, 36, 5);
      cableGeo.rotateZ(Math.PI * 0.5);
      for (const cy of [12.4, 11.2]) {
        const cable = new THREE.Mesh(cableGeo, cyanGlow);
        cable.position.set(0, cy, b.minZ - 5.5);
        envGroup.add(cable);
      }
      break;
    }

    case 'industrial': {
      // Massive yellow/rust Container Gantry Crane straddling the yard + stacked cargo containers!
      const craneZ = b.minZ + 6;
      const legH = 14.5;
      for (const lx of [b.minX - 2, b.maxX + 2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.8, legH, 2.4), hazardMat);
        leg.position.set(lx, legH * 0.5, craneZ);
        addStylizedOutline(leg, 0.03, 0x0b1120);
        envGroup.add(leg);
      }
      const span = b.maxX - b.minX + 10;
      const boom = new THREE.Mesh(new THREE.BoxGeometry(span, 2.1, 2.6), hazardMat);
      boom.position.set(0, legH + 0.5, craneZ);
      const trolley = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 3.4), rustedMat);
      trolley.position.set(-6, legH - 1.4, craneZ);
      const cabGlow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.15), amberGlow);
      cabGlow.position.set(-6, legH - 1.6, craneZ + 1.75);
      addStylizedOutline(boom, 0.03, 0x0b1120);
      envGroup.add(boom, trolley, cabGlow);

      // Stacked colorful shipping containers behind the compound wall
      const colors = [0x9a3412, 0x0e7490, 0x3f6212];
      for (let i = 0; i < 3; i++) {
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.8, 3.2), makeToonMat(colors[i]));
        c1.position.set(-16 + i * 16, 1.4, b.minZ - 5.2);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.8, 3.2), makeToonMat(colors[(i + 1) % 3]));
        c2.position.set(-16 + i * 16, 4.2, b.minZ - 5.2);
        addStylizedOutline(c1, 0.02, 0x0b1120);
        addStylizedOutline(c2, 0.02, 0x0b1120);
        envGroup.add(c1, c2);
      }
      break;
    }

    case 'detention':
    default: {
      // Fortified concrete Gatehouse overhang + rotating Radar Mast + painted Helipad ring!
      const overhang = new THREE.Mesh(new THREE.BoxGeometry(14.0, 2.4, 4.6), concreteMat);
      overhang.position.set(0, 5.2, b.maxZ + 0.2);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.45, 4.8), hazardMat);
      stripe.position.set(0, 4.15, b.maxZ + 0.2);
      addStylizedOutline(overhang, 0.03, 0x0b1120);
      envGroup.add(overhang, stripe);

      // Tall Radar Mast behind Civic HQ / Block B
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.65, 13.5, 6), steelMat);
      mast.position.set(16, 6.75, b.minZ - 5.2);
      const dish = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 1.4), rustedMat);
      dish.position.set(16, 13.4, b.minZ - 5.2);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      beacon.position.set(16, 14.3, b.minZ - 5.2);
      envGroup.add(mast, dish, beacon);
      break;
    }
  }
}
