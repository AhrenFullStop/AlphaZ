import * as THREE from 'three';
import type { ObstacleDef } from '../../types';
import {
  createChainlinkTexture,
  createClapboardSidingTexture,
  createConcreteNormalMap,
  createConcreteTexture,
  createCorrugatedRoofTexture,
  createFoliageTexture,
  createRustedSteelTexture,
  createWoodPlankTexture,
} from '../textures';
import { addStylizedOutline, makeStdMat, makeToonMat, type ObstacleMeshHandle } from './shared';

export function buildArchitectureObstacle(def: ObstacleDef, group: THREE.Group, handle: ObstacleMeshHandle): boolean {
  const { w, d, h } = def;
  switch (def.kind) {
    case 'wall_concrete': {
      const isInterior = Boolean(def.interiorOfBuildingId);
      const tex = (isInterior ? createClapboardSidingTexture() : createConcreteTexture()).clone();
      tex.repeat.set(Math.max(1, Math.max(w, d) / 2.6), Math.max(1, h / 2.4));
      tex.needsUpdate = true;

      const normTex = isInterior ? null : createConcreteNormalMap().clone();
      if (normTex) {
        normTex.repeat.copy(tex.repeat);
        normTex.needsUpdate = true;
      }

      const wallMat = new THREE.MeshStandardMaterial({
        map: tex,
        ...(normTex ? { normalMap: normTex, normalScale: new THREE.Vector2(0.75, 0.75) } : {}),
        color: isInterior ? 0x9fb3c8 : 0xb8c6d6,
        roughness: 0.80,
        metalness: 0.06,
      });
      const capMat = makeToonMat(0x55687d);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h * 0.5;
      group.add(body);

      const coping = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.12, d + 0.08), capMat);
      coping.position.y = h + 0.04;
      group.add(coping);

      if (!isInterior && Math.max(w, d) >= 3) {
        const isX = w >= d;
        const pilGeo = new THREE.BoxGeometry(isX ? 0.28 : w + 0.14, h + 0.06, isX ? d + 0.14 : 0.28);
        const p1 = new THREE.Mesh(pilGeo, capMat);
        p1.position.set(isX ? -w * 0.5 + 0.16 : 0, h * 0.5, isX ? 0 : -d * 0.5 + 0.16);
        const p2 = p1.clone();
        if (isX) p2.position.x = w * 0.5 - 0.16;
        else p2.position.z = d * 0.5 - 0.16;
        group.add(p1, p2);
      }
      break;
    }

    case 'wall_wood_weak': {
      const woodTex = createWoodPlankTexture().clone();
      woodTex.repeat.set(Math.max(1, Math.max(w, d) / 2), Math.max(1, h / 2));
      woodTex.needsUpdate = true;

      const plankMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xe2b888,
        roughness: 0.84,
      });
      const braceMat = makeToonMat(0x6e4e34);
      const sandbagMat = makeToonMat(0x9e9075);
      const barrelMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x9c6850,
        roughness: 0.7,
        metalness: 0.34,
      });

      const intactGroup = new THREE.Group();
      const brokenGroup = new THREE.Group();
      brokenGroup.visible = false;
      group.add(intactGroup, brokenGroup);

      const isX = w >= d;
      const span = Math.max(w, d);
      const thick = Math.max(0.14, Math.min(w, d) * 0.75);
      const plankCount = Math.max(5, Math.min(14, Math.round(span * 2.4)));
      const pSpan = span / plankCount;

      const rig = new THREE.Group();
      if (!isX) rig.rotation.y = Math.PI / 2;
      intactGroup.add(rig);

      for (let i = 0; i < plankCount; i++) {
        const isNotch = i === Math.floor(plankCount * 0.5);
        const jitter = ((i * 37) % 11) * 0.018;
        const pH = h * (isNotch ? 0.74 : 0.90 + jitter);
        const plank = new THREE.Mesh(new THREE.BoxGeometry(pSpan * 0.91, pH, thick), plankMat);
        plank.position.set(-span * 0.5 + pSpan * (i + 0.5), pH * 0.5, ((i % 2) - 0.5) * 0.035);
        plank.rotation.z = isNotch ? 0.09 : ((i % 3) - 1) * 0.03;
        rig.add(plank);
      }

      const brace1 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.96, 0.17, thick + 0.08), braceMat);
      brace1.position.set(0, h * 0.30, 0);
      const brace2 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.88, 0.16, thick + 0.08), braceMat);
      brace2.position.set(0, h * 0.70, 0);
      brace2.rotation.z = -0.09;
      rig.add(brace1, brace2);

      if (span >= 2.2) {
        const bagGeo = new THREE.CapsuleGeometry(0.11, 0.28, 4, 6);
        for (let b = 0; b < 3; b++) {
          const bag = new THREE.Mesh(bagGeo, sandbagMat);
          bag.rotation.z = Math.PI / 2;
          bag.position.set(-span * 0.32 + b * 0.34, 0.10 + (b === 1 ? 0.16 : 0), thick * 0.75 + 0.16);
          bag.rotation.y = (b - 1) * 0.14;
          rig.add(bag);
        }
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 10), barrelMat);
        drum.position.set(span * 0.34, 0.36, thick * 0.7 + 0.22);
        rig.add(drum);
      }

      for (let i = 0; i < 7; i++) {
        const rubble = new THREE.Mesh(
          new THREE.BoxGeometry(0.24 + (i % 3) * 0.18, 0.08, 0.55 + (i % 2) * 0.3),
          plankMat
        );
        rubble.position.set(-w * 0.35 + (i / 6) * w * 0.7, 0.05, ((i % 3) - 1) * 0.35);
        rubble.rotation.y = i * 1.15;
        rubble.rotation.z = 0.09;
        brokenGroup.add(rubble);
      }

      handle.setDestroyed = () => {
        intactGroup.visible = false;
        brokenGroup.visible = true;
        handle.setHighlighted(null);
      };
      break;
    }

    case 'fence_chainlink': {
      const chainTex = createChainlinkTexture().clone();
      const span = Math.max(w, d);
      chainTex.repeat.set(Math.max(1, span * 1.15), Math.max(1, h * 0.92));
      chainTex.needsUpdate = true;

      const meshMat = new THREE.MeshStandardMaterial({
        map: chainTex,
        transparent: true,
        alphaTest: 0.18,
        side: THREE.DoubleSide,
        roughness: 0.42,
        metalness: 0.65,
      });
      const postMat = makeToonMat(0x6c8096);
      const barbMat = new THREE.MeshStandardMaterial({
        color: 0x4b5563,
        roughness: 0.45,
        metalness: 0.72,
      });

      const isAlongX = w >= d;
      const panelGeo = isAlongX ? new THREE.PlaneGeometry(w, h) : new THREE.PlaneGeometry(d, h);
      const panel = new THREE.Mesh(panelGeo, meshMat);
      panel.position.y = h * 0.5;
      if (!isAlongX) panel.rotation.y = Math.PI / 2;
      panel.castShadow = false;
      group.add(panel);

      const postCount = Math.max(2, Math.ceil(span / 2.5) + 1);
      const postGeo = new THREE.CylinderGeometry(0.055, 0.055, h + 0.22, 6);
      for (let i = 0; i < postCount; i++) {
        const t = i / (postCount - 1) - 0.5;
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(isAlongX ? t * w : 0, (h + 0.22) * 0.5, isAlongX ? 0 : t * d);
        group.add(post);

        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 5), postMat);
          arm.position.set(post.position.x, h + 0.22, post.position.z);
          if (isAlongX) arm.rotation.x = side * 0.52;
          else arm.rotation.z = side * 0.52;
          group.add(arm);
        }
      }

      const topRail = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? w : 0.07, 0.065, isAlongX ? 0.07 : d),
        postMat
      );
      topRail.position.y = h;
      group.add(topRail);

      // 3 taut barbed-wire strands along angled outriggers
      const strandGeo = new THREE.BoxGeometry(isAlongX ? w : 0.014, 0.014, isAlongX ? 0.014 : d);
      for (let k = 0; k < 3; k++) {
        const sOff = (k + 1) * 0.085;
        const strand = new THREE.Mesh(strandGeo, barbMat);
        strand.position.set(isAlongX ? 0 : sOff, h + 0.14 + k * 0.09, isAlongX ? sOff : 0);
        group.add(strand);
      }

      const coilCount = Math.max(4, Math.floor(span * 1.6));
      const coilGeo = new THREE.TorusGeometry(0.13, 0.009, 4, 8);
      for (let i = 0; i < coilCount; i++) {
        const t = (i + 0.5) / coilCount - 0.5;
        const coil = new THREE.Mesh(coilGeo, barbMat);
        coil.position.set(isAlongX ? t * w : 0, h + 0.28, isAlongX ? 0 : t * d);
        coil.rotation.y = isAlongX ? 0.42 : Math.PI / 2 + 0.42;
        group.add(coil);
      }
      break;
    }

    case 'gate': {
      const frameMat = makeToonMat(0x47596e);
      const barMat = makeToonMat(0x647a94);
      const boothMat = new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        normalMap: createConcreteNormalMap(),
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x556b84,
        roughness: 0.72,
      });
      const beaconMat = new THREE.MeshBasicMaterial({
        color: def.locked ? 0x38bdf8 : 0x4ade80,
      });

      const isAlongX = w >= d;
      const span = Math.max(w, d);

      const postGeo = new THREE.BoxGeometry(0.24, h + 0.26, 0.24);
      const pLeft = new THREE.Mesh(postGeo, frameMat);
      pLeft.position.set(isAlongX ? -w * 0.5 : 0, (h + 0.26) * 0.5, isAlongX ? 0 : -d * 0.5);
      const pRight = new THREE.Mesh(postGeo, frameMat);
      pRight.position.set(isAlongX ? w * 0.5 : 0, (h + 0.26) * 0.5, isAlongX ? 0 : d * 0.5);
      group.add(pLeft, pRight);

      const gateLeaf = new THREE.Group();
      group.add(gateLeaf);

      const leafTop = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? w * 0.94 : 0.11, 0.11, isAlongX ? 0.11 : d * 0.94),
        frameMat
      );
      leafTop.position.y = h - 0.1;
      const leafMid = leafTop.clone();
      leafMid.position.y = h * 0.5;
      const leafBot = leafTop.clone();
      leafBot.position.y = 0.18;
      gateLeaf.add(leafTop, leafMid, leafBot);

      const barCount = Math.max(6, Math.floor(span * 3.4));
      const barGeo = new THREE.CylinderGeometry(0.028, 0.028, h - 0.18, 6);
      for (let i = 0; i < barCount; i++) {
        const t = i / (barCount - 1) - 0.5;
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set(isAlongX ? t * w * 0.9 : 0, h * 0.5 + 0.04, isAlongX ? 0 : t * d * 0.9);
        gateLeaf.add(bar);
      }

      const booth = new THREE.Group();
      booth.position.set(
        isAlongX ? w * 0.5 + 0.62 : 0.62,
        0,
        isAlongX ? 0.25 : d * 0.5 + 0.62
      );
      const boothH = Math.min(2.45, h + 0.25);
      const boothBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, boothH, 1.05), boothMat);
      boothBody.position.y = boothH * 0.5;
      const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 1.32), frameMat);
      boothRoof.position.y = boothH + 0.08;
      const boothGlassMat = new THREE.MeshStandardMaterial({
        color: 0x1a2838,
        emissive: 0xd97706,
        emissiveIntensity: 0.24,
        roughness: 0.22,
        metalness: 0.65,
      });
      const boothWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.64, 1.09),
        boothGlassMat
      );
      boothWindow.position.y = boothH * 0.68;
      const boothWindowSide = new THREE.Mesh(
        new THREE.BoxGeometry(1.09, 0.64, 0.86),
        boothGlassMat
      );
      boothWindowSide.position.y = boothH * 0.68;
      const boothSill = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.08, 1.16),
        frameMat
      );
      boothSill.position.y = boothH * 0.68 - 0.34;
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.18, 8), beaconMat);
      beacon.position.y = boothH + 0.25;
      booth.add(boothBody, boothRoof, boothWindow, boothWindowSide, boothSill, beacon);
      group.add(booth);

      let slideRaf = 0;
      let currentSlide = def.locked ? 0 : 1;
      const applySlide = (val: number) => {
        const offset = val * span * 0.88;
        if (isAlongX) gateLeaf.position.x = -offset;
        else gateLeaf.position.z = -offset;
      };
      applySlide(currentSlide);

      handle.setGateOpen = (open: boolean) => {
        const target = open ? 1 : 0;
        beaconMat.color.setHex(open ? 0x4ade80 : 0x38bdf8);

        if (slideRaf) cancelAnimationFrame(slideRaf);
        const start = currentSlide;
        const startTime = performance.now();
        const dur = 520;
        const step = (now: number) => {
          const p = Math.min(1, (now - startTime) / dur);
          const eased = 1 - Math.pow(1 - p, 3);
          currentSlide = start + (target - start) * eased;
          applySlide(currentSlide);
          if (p < 1) slideRaf = requestAnimationFrame(step);
          else slideRaf = 0;
        };
        slideRaf = requestAnimationFrame(step);
      };
      break;
    }

    case 'vent': {
      const ductMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x677c94,
        roughness: 0.5,
        metalness: 0.52,
      });
      const interiorMat = makeStdMat(0x0f1826, 0.95, 0.0);
      const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      const ventH = Math.max(0.76, Math.min(1.15, h));
      const outer = new THREE.Mesh(new THREE.BoxGeometry(w, ventH, d), ductMat);
      outer.position.y = ventH * 0.5;
      group.add(outer);

      const opening = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, ventH * 0.68, d + 0.05), interiorMat);
      opening.position.y = ventH * 0.36;
      group.add(opening);

      for (let i = 0; i < 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.04, 0.05), ductMat);
        slat.position.set(0, ventH * 0.56 + i * 0.09, d * 0.5 + 0.04);
        slat.rotation.z = (i - 1) * 0.09;
        group.add(slat);
      }

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.90, 0.065, d + 0.09), cyanGlowMat);
      topBar.position.y = ventH * 0.74;
      const sideGeo = new THREE.BoxGeometry(0.065, ventH * 0.74, d + 0.09);
      const leftBar = new THREE.Mesh(sideGeo, cyanGlowMat);
      leftBar.position.set(-w * 0.42, ventH * 0.37, 0);
      const rightBar = leftBar.clone();
      rightBar.position.x = w * 0.42;
      group.add(topBar, leftBar, rightBar);
      break;
    }

    case 'hedge': {
      const folTex = createFoliageTexture();
      const leafMats = [
        makeToonMat(0x4b805d, { map: folTex }),
        makeToonMat(0x3b694c, { map: folTex }),
        makeToonMat(0x5d9971, { map: folTex }),
      ];

      const countX = Math.max(3, Math.round(w * 1.45));
      const countZ = Math.max(2, Math.round(d * 1.45));
      const baseR = Math.min(0.68, Math.max(0.36, Math.min(w, d) * 0.46));
      const puffGeo = new THREE.IcosahedronGeometry(baseR, 1);

      for (let ix = 0; ix < countX; ix++) {
        for (let iz = 0; iz < countZ; iz++) {
          const seed = ix * 31 + iz * 17 + Math.round(def.x * 7 + def.z * 13);
          const jx = ((seed % 7) - 3) * 0.045;
          const jz = (((seed * 3) % 7) - 3) * 0.045;
          const tx = countX === 1 ? 0 : (ix / (countX - 1) - 0.5) * (w * 0.82) + jx;
          const tz = countZ === 1 ? 0 : (iz / (countZ - 1) - 0.5) * (d * 0.82) + jz;

          const lowPuff = new THREE.Mesh(puffGeo, leafMats[(ix + iz) % 2]);
          lowPuff.position.set(tx, h * 0.36, tz);
          lowPuff.scale.set(1.18, Math.max(0.75, (h * 0.55) / baseR), 1.15);
          lowPuff.rotation.set((seed % 5) * 0.25, seed * 0.7, 0);
          group.add(lowPuff);

          const topPuff = new THREE.Mesh(puffGeo, leafMats[(ix + iz + 1) % 3]);
          topPuff.position.set(tx + jx * 0.7, h * 0.72 + ((seed % 5) - 2) * 0.04, tz + jz * 0.7);
          topPuff.scale.set(0.96, Math.max(0.62, (h * 0.42) / baseR), 0.96);
          topPuff.rotation.set(seed * 0.5, (seed % 9) * 0.4, 0);
          group.add(topPuff);
        }
      }
      break;
    }

    case 'building': {
      const sidingTex = createClapboardSidingTexture().clone();
      sidingTex.repeat.set(Math.max(1, w / 3.0), Math.max(1, h / 2.8));
      sidingTex.needsUpdate = true;

      const roofTex = createCorrugatedRoofTexture().clone();
      roofTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
      roofTex.needsUpdate = true;

      const facadeMat = new THREE.MeshStandardMaterial({
        map: sidingTex,
        color: 0xa2b8cf,
        roughness: 0.80,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x62738a,
        roughness: 0.76,
      });
      const trimMat = makeToonMat(0x36465c);
      const litWinMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      const darkWinMat = makeToonMat(0x1f2e42);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
      body.position.y = h * 0.5;
      group.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.44, 0.26, d + 0.44), roofMat);
      roof.position.y = h + 0.13;
      group.add(roof);

      const winCount = Math.max(1, Math.min(4, Math.floor(w / 2.2)));
      for (let i = 0; i < winCount; i++) {
        const wx = winCount === 1 ? 0 : (i / (winCount - 1) - 0.5) * (w - 1.4);
        const mat = i % 2 === 0 ? litWinMat : darkWinMat;
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.08, 0.10), trimMat);
        winFrame.position.set(wx, Math.min(h - 1.1, h * 0.56), d * 0.5 + 0.01);
        const winGlass = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.94, 0.12), mat);
        winGlass.position.copy(winFrame.position);
        const winBack = winGlass.clone();
        winBack.position.z = -d * 0.5 - 0.02;
        group.add(winFrame, winGlass, winBack);
      }
      break;
    }

    case 'ladder': {
      // Crisp weathered metal rung ladder leaning cleanly up against watchtowers & walkable rooftops!
      const railMat = makeToonMat(0x889bb0);
      const rungMat = makeToonMat(0xb8c8da);

      const ladH = Math.max(2.6, def.climbTargetY ?? h);
      const ladW = Math.max(0.55, Math.min(0.85, w));

      const ladderGroup = new THREE.Group();
      // Slight lean angle against structure wall
      ladderGroup.rotation.x = -0.09;
      group.add(ladderGroup);

      const railGeo = new THREE.CylinderGeometry(0.032, 0.032, ladH + 0.35, 6);
      const railL = new THREE.Mesh(railGeo, railMat);
      railL.position.set(-ladW * 0.46, (ladH + 0.2) * 0.5, 0);
      const railR = railL.clone();
      railR.position.x = ladW * 0.46;
      addStylizedOutline(railL, 0.012, 0x0d1524);
      addStylizedOutline(railR, 0.012, 0x0d1524);
      ladderGroup.add(railL, railR);

      const rungCount = Math.max(6, Math.round(ladH / 0.38));
      const rungGeo = new THREE.CylinderGeometry(0.022, 0.022, ladW * 0.92, 6);
      for (let i = 0; i < rungCount; i++) {
        const rung = new THREE.Mesh(rungGeo, rungMat);
        rung.rotation.z = Math.PI / 2;
        rung.position.set(0, 0.32 + i * ((ladH - 0.35) / Math.max(1, rungCount - 1)), 0);
        ladderGroup.add(rung);
      }

      // Subtle glowing upward chevron cue at base so verticality is immediately readable
      const chevronMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.24, 3), chevronMat);
      chevron.name = '__no_outline__';
      chevron.position.set(0, 0.48, 0.24);
      group.add(chevron);
      break;
    }

    case 'barrier': {
      // Authentic tapered highway concrete Jersey barrier with corner amber reflectors
      const concMat = new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        normalMap: createConcreteNormalMap(),
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x9aa6b4,
        roughness: 0.88,
        metalness: 0.04,
      });
      const darkBaseMat = makeStdMat(0x525d6b, 0.92, 0.04);
      const reflectorMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0x92400e,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      });

      const bh = Math.max(0.95, Math.min(1.16, h || 1.05));
      const alongX = w >= d;
      const span = alongX ? w : d;
      const thick = Math.max(0.64, alongX ? d : w);
      const halfT = thick * 0.5;

      // Cross-section profile (classic sloped New Jersey barrier!)
      const profile = new THREE.Shape();
      profile.moveTo(-halfT, 0);
      profile.lineTo(halfT, 0);
      profile.lineTo(halfT, bh * 0.14);
      profile.lineTo(halfT * 0.48, bh * 0.38);
      profile.lineTo(halfT * 0.32, bh);
      profile.lineTo(-halfT * 0.32, bh);
      profile.lineTo(-halfT * 0.48, bh * 0.38);
      profile.lineTo(-halfT, bh * 0.14);
      profile.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(profile, {
        depth: span,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      extrudeGeo.translate(0, 0, -span * 0.5);
      if (alongX) {
        extrudeGeo.rotateY(Math.PI * 0.5);
      }

      const body = new THREE.Mesh(extrudeGeo, concMat);
      // Recessed lifting slots near bottom foot
      const slotW = alongX ? 0.36 : thick + 0.03;
      const slotD = alongX ? thick + 0.03 : 0.36;
      const slotL = new THREE.Mesh(new THREE.BoxGeometry(slotW, 0.11, slotD), darkBaseMat);
      const slotR = slotL.clone();
      if (alongX) {
        slotL.position.set(-span * 0.28, 0.06, 0);
        slotR.position.set(span * 0.28, 0.06, 0);
      } else {
        slotL.position.set(0, 0.06, -span * 0.28);
        slotR.position.set(0, 0.06, span * 0.28);
      }

      // Subtle reflective amber tabs near top corners (both sides)
      const refW = alongX ? 0.28 : halfT * 0.7 + 0.04;
      const refD = alongX ? halfT * 0.7 + 0.04 : 0.28;
      const ref1 = new THREE.Mesh(new THREE.BoxGeometry(refW, 0.09, refD), reflectorMat);
      const ref2 = ref1.clone();
      if (alongX) {
        ref1.position.set(-span * 0.36, bh * 0.84, 0);
        ref2.position.set(span * 0.36, bh * 0.84, 0);
      } else {
        ref1.position.set(0, bh * 0.84, -span * 0.36);
        ref2.position.set(0, bh * 0.84, span * 0.36);
      }

      group.add(body, slotL, slotR, ref1, ref2);
      break;
    }

    default:
      return false;
  }
  return true;
}
