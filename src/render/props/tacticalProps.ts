import * as THREE from 'three';
import type { ObstacleDef } from '../../types';
import {
  createCorrugatedRoofTexture,
  createRustedSteelTexture,
  createWoodPlankTexture,
} from '../textures';
import { addStylizedOutline, makeStdMat, makeToonMat, type ObstacleMeshHandle } from './shared';

export function buildTacticalObstacle(def: ObstacleDef, group: THREE.Group, handle: ObstacleMeshHandle): boolean {
  const { w, d, h } = def;
  switch (def.kind) {
    case 'dumpster': {
      const steelTex = createRustedSteelTexture();
      const steelMat = new THREE.MeshStandardMaterial({
        map: steelTex,
        color: 0x70929e,
        roughness: 0.60,
        metalness: 0.35,
      });
      const ribMat = makeToonMat(0x354d58);
      const lidMat = makeToonMat(0x212936);

      const tub = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.80, d), steelMat);
      tub.position.y = h * 0.48;
      addStylizedOutline(tub, 0.018, 0x0d1524);
      group.add(tub);

      const topRim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.09, d + 0.08), ribMat);
      topRim.position.y = h * 0.86;
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h * 0.18, d * 0.36), ribMat);
      pocket.position.set(0, h * 0.52, 0);
      const vertRibL = new THREE.Mesh(new THREE.BoxGeometry(0.08, h * 0.78, d + 0.06), ribMat);
      vertRibL.position.set(-w * 0.28, h * 0.48, 0);
      const vertRibR = vertRibL.clone();
      vertRibR.position.x = w * 0.28;
      group.add(topRim, pocket, vertRibL, vertRibR);

      const lidL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.11, d + 0.10), lidMat);
      lidL.position.set(-w * 0.25, h * 0.94, 0);
      lidL.rotation.x = 0.10;
      const lidR = lidL.clone();
      lidR.position.x = w * 0.25;
      lidR.rotation.x = 0.15;
      group.add(lidL, lidR);

      const wheelGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.075, 8);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, lidMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx * (w * 0.41), 0.085, sz * (d * 0.39));
          group.add(wheel);
        }
      }
      break;
    }

    case 'crate': {
      const woodTex = createWoodPlankTexture();
      const crateMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xd4a878,
        roughness: 0.82,
      });
      const frameMat = makeToonMat(0x7c5a3a);

      const intact = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.94, d * 0.94), crateMat);
      box.position.y = h * 0.5;
      addStylizedOutline(box, 0.015, 0x0d1524);
      intact.add(box);

      const topFrame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), frameMat);
      topFrame.position.y = h - 0.06;
      const botFrame = topFrame.clone();
      botFrame.position.y = 0.06;
      intact.add(topFrame, botFrame);
      group.add(intact);

      handle.setDestroyed = () => {
        intact.visible = false;
        handle.setHighlighted(null);
      };
      break;
    }

    case 'watchtower': {
      const woodTex = createWoodPlankTexture();
      const timberMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xbf976d,
        roughness: 0.84,
      });
      const darkWoodMat = makeToonMat(0x6b4e34);
      const roofMat = new THREE.MeshStandardMaterial({
        map: createCorrugatedRoofTexture(),
        color: 0x627082,
        roughness: 0.78,
      });

      const towerH = Math.max(3.8, h);
      const deckY = towerH * 0.62;
      const bw = Math.max(2.1, w);
      const bd = Math.max(2.1, d);

      const stiltGeo = new THREE.CylinderGeometry(0.10, 0.11, towerH, 8);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const stilt = new THREE.Mesh(stiltGeo, darkWoodMat);
          stilt.position.set(sx * (bw * 0.44), towerH * 0.5, sz * (bd * 0.44));
          stilt.rotation.z = sx * 0.035;
          stilt.rotation.x = -sz * 0.035;
          group.add(stilt);
        }
      }

      const braceLen = Math.hypot(bw * 0.85, deckY * 0.9);
      const braceGeo = new THREE.BoxGeometry(0.10, braceLen, 0.10);
      for (const sz of [-1, 1]) {
        const b1 = new THREE.Mesh(braceGeo, darkWoodMat);
        b1.position.set(0, deckY * 0.48, sz * bd * 0.44);
        b1.rotation.z = Math.atan2(bw * 0.85, deckY * 0.9);
        const b2 = b1.clone();
        b2.rotation.z = -b1.rotation.z;
        group.add(b1, b2);
      }

      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.24, 0.19, bd + 0.24), timberMat);
      deck.position.y = deckY;
      group.add(deck);

      const wallH = 0.96;
      const paraFront = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.18, wallH, 0.13), timberMat);
      paraFront.position.set(0, deckY + wallH * 0.5, bd * 0.48);
      const paraBack = paraFront.clone();
      paraBack.position.z = -bd * 0.48;
      const paraLeft = new THREE.Mesh(new THREE.BoxGeometry(0.13, wallH, bd + 0.18), timberMat);
      paraLeft.position.set(-bw * 0.48, deckY + wallH * 0.5, 0);
      const paraRight = paraLeft.clone();
      paraRight.position.x = bw * 0.48;
      group.add(paraFront, paraBack, paraLeft, paraRight);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(bw, bd) * 0.92, 1.02, 4), roofMat);
      roof.position.y = towerH + 0.45;
      roof.rotation.y = Math.PI / 4;
      group.add(roof);

      const spotlightPivot = new THREE.Object3D();
      spotlightPivot.position.set(0, deckY + 1.25, 0);
      group.add(spotlightPivot);

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.30), makeToonMat(0x2d3a4b));
      housing.position.set(0, 0, bd * 0.44);
      const lampLens = new THREE.Mesh(
        new THREE.BoxGeometry(0.30, 0.20, 0.04),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lampLens.position.set(0, 0, bd * 0.44 + 0.16);
      spotlightPivot.add(housing, lampLens);

      // Pulsing red aviation/radio mast beacon atop watchtower peak
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.95, 6), makeToonMat(0x334155));
      mast.position.set(0, towerH + 1.25, 0);
      const towerBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), towerBeaconMat);
      towerBeacon.name = '__no_outline__';
      towerBeacon.position.set(0, towerH + 1.74, 0);
      towerBeacon.userData.radioBeacon = true;
      group.add(mast, towerBeacon);

      handle.spotlightPivot = spotlightPivot;
      break;
    }

    case 'generator': {
      const yellowMat = makeToonMat(0xf5b818);
      const steelMat = makeToonMat(0x46586e);
      const grilleMat = makeToonMat(0x1b2434);
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.16, d + 0.12), steelMat);
      base.position.y = 0.08;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.84, d), yellowMat);
      body.position.y = h * 0.42 + 0.14;
      addStylizedOutline(body, 0.018, 0x0d1524);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, h * 0.45, d + 0.04), grilleMat);
      vent.position.y = h * 0.52;
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.45, 8), steelMat);
      exhaust.position.set(w * 0.32, h + 0.16, -d * 0.25);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), ledMat);
      led.name = '__no_outline__';
      led.position.set(-w * 0.28, h + 0.09, d * 0.25);

      group.add(base, body, vent, exhaust, led);

      handle.setGeneratorActive = (active: boolean) => {
        ledMat.color.setHex(active ? 0x4ade80 : 0xef4444);
      };
      break;
    }

    case 'desk': {
      const deskWood = new THREE.MeshStandardMaterial({
        map: createWoodPlankTexture(),
        color: 0xb5885e,
        roughness: 0.72,
      });
      const metalDrawer = makeToonMat(0x46586e);
      const paperMat = makeToonMat(0xeee5d3);
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });

      const deskH = Math.max(0.75, Math.min(1.05, h));
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), deskWood);
      top.position.y = deskH - 0.04;
      const drawerL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, deskH - 0.1, d * 0.88), metalDrawer);
      drawerL.position.set(-w * 0.34, (deskH - 0.1) * 0.5, 0);
      const drawerR = drawerL.clone();
      drawerR.position.x = w * 0.34;
      const modPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, deskH * 0.65, 0.06), metalDrawer);
      modPanel.position.set(0, deskH * 0.52, -d * 0.36);

      const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.06), makeToonMat(0x283446));
      monitor.position.set(-w * 0.14, deskH + 0.18, -d * 0.16);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.07), screenMat);
      screen.position.copy(monitor.position);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.015, 0.24), paperMat);
      sheet.position.set(w * 0.2, deskH + 0.01, d * 0.12);
      sheet.rotation.y = 0.22;

      group.add(top, drawerL, drawerR, modPanel, monitor, screen, sheet);
      break;
    }

    case 'locker': {
      const lockerMat = new THREE.MeshStandardMaterial({
        map: createRustedSteelTexture(),
        color: 0x6e879e,
        roughness: 0.56,
        metalness: 0.42,
      });
      const slotMat = makeToonMat(0x1f2b3a);
      const handleMat = makeToonMat(0xdce6f2);

      const lockerH = Math.max(1.75, h);
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, lockerH, d), lockerMat);
      cabinet.position.y = lockerH * 0.5;
      addStylizedOutline(cabinet, 0.016, 0x0d1524);
      group.add(cabinet);

      const bayCount = Math.max(2, Math.min(4, Math.round(w / 0.62)));
      const bayW = w / bayCount;
      for (let i = 0; i < bayCount; i++) {
        const bx = -w * 0.5 + bayW * (i + 0.5);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.025, lockerH - 0.1, d + 0.02), slotMat);
        seam.position.set(bx - bayW * 0.48, lockerH * 0.5, 0);
        const louver = new THREE.Mesh(new THREE.BoxGeometry(bayW * 0.62, 0.16, d + 0.03), slotMat);
        louver.position.set(bx, lockerH * 0.82, 0);
        const latch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, d + 0.05), handleMat);
        latch.position.set(bx + bayW * 0.32, lockerH * 0.52, 0);
        group.add(seam, louver, latch);
      }
      break;
    }

    case 'supply_cache': {
      const caseMat = makeToonMat(0x4b6148);
      const trimMat = makeToonMat(0x283446);
      const lootGlowMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

      const cacheH = Math.max(0.7, h);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, cacheH * 0.72, d), caseMat);
      base.position.y = cacheH * 0.36;
      addStylizedOutline(base, 0.016, 0x0d1524);

      const lid = new THREE.Group();
      lid.position.set(0, cacheH * 0.72, -d * 0.46);
      const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, cacheH * 0.24, d + 0.05), trimMat);
      lidMesh.position.set(0, cacheH * 0.12, d * 0.46);
      lid.add(lidMesh);

      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, 0.09, d + 0.07), lootGlowMat);
      glowStrip.name = '__no_outline__';
      glowStrip.position.y = cacheH * 0.70;

      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.12, 8), lootGlowMat);
      beacon.name = '__no_outline__';
      beacon.position.set(0, cacheH + 0.04, 0);

      const cacheLight = new THREE.PointLight(0x4ade80, 3.0, 5.2, 1.7);
      cacheLight.position.set(0, cacheH + 0.4, 0);

      group.add(base, lid, glowStrip, beacon, cacheLight);

      handle.setDestroyed = () => {
        lid.rotation.x = -1.35;
        lootGlowMat.color.setHex(0x334155);
        beacon.visible = false;
        cacheLight.intensity = 0;
        handle.setHighlighted(null);
      };
      break;
    }

    case 'alarm_post': {
      // Far Cry 3 Outpost Alarm Post: tall steel pole, yellow/red control panel, megaphone horns,
      // and bright crimson siren beacon (disables cleanly on setGeneratorActive(false) / setDestroyed())!
      const poleMat = makeToonMat(0x526378);
      const boxYellow = makeToonMat(0xeab308);
      const boxRed = makeToonMat(0xdc2626);
      const hornMat = makeToonMat(0xdbe4ef);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

      const poleH = Math.max(3.4, h);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 8), poleMat);
      base.position.y = 0.12;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, poleH, 8), poleMat);
      pole.position.y = poleH * 0.5;
      addStylizedOutline(pole, 0.016, 0x0d1524);

      // Waist-height yellow/red alarm switch box
      const ctrlBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.30), boxYellow);
      ctrlBox.position.set(0, 1.25, 0.16);
      addStylizedOutline(ctrlBox, 0.016, 0x0d1524);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.32), boxRed);
      stripe.position.set(0, 1.44, 0.16);
      const lever = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.16, 4, 6), boxRed);
      lever.position.set(0.26, 1.25, 0.16);
      lever.rotation.z = -0.35;

      // Twin megaphone siren horns at top of pole
      const hornGeo = new THREE.ConeGeometry(0.20, 0.42, 10, 1, true);
      const hornL = new THREE.Mesh(hornGeo, hornMat);
      hornL.position.set(-0.24, poleH - 0.35, 0);
      hornL.rotation.z = -Math.PI * 0.42;
      const hornR = new THREE.Mesh(hornGeo, hornMat);
      hornR.position.set(0.24, poleH - 0.35, 0);
      hornR.rotation.z = Math.PI * 0.42;

      // Crimson beacon dome + subtle red glow
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), beaconMat);
      beacon.name = '__no_outline__';
      beacon.position.y = poleH + 0.14;
      beacon.userData.radioBeacon = true;
      const alarmGlow = new THREE.PointLight(0xef4444, 4.2, 6.5, 1.6);
      alarmGlow.position.y = poleH + 0.22;

      group.add(base, pole, ctrlBox, stripe, lever, hornL, hornR, beacon, alarmGlow);

      const disableAlarm = () => {
        beaconMat.color.setHex(0x334155);
        alarmGlow.intensity = 0;
        lever.rotation.z = -2.4;
        handle.setHighlighted(null);
      };

      handle.setGeneratorActive = (active: boolean) => {
        if (!active) {
          disableAlarm();
        } else {
          beaconMat.color.setHex(0xef4444);
          alarmGlow.intensity = 4.2;
          lever.rotation.z = -0.35;
        }
      };
      handle.setDestroyed = disableAlarm;
      break;
    }

    case 'armory': {
      // Far Cry 3 Outpost Armory: military olive ammo-cage / weapon locker with hazard stripes,
      // racked rifle silhouettes inside, and glowing amber/emerald loot beacon!
      const oliveMat = makeToonMat(0x4a5d42);
      const cageMat = makeToonMat(0x283444);
      const hazardMat = makeToonMat(0xf59e0b);
      const gunMat = makeToonMat(0x181f29);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

      const armH = Math.max(1.85, h);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, armH, d * 0.72), oliveMat);
      body.position.set(0, armH * 0.5, -d * 0.14);
      addStylizedOutline(body, 0.018, 0x0d1524);

      const header = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08), cageMat);
      header.position.y = armH - 0.08;
      const hazBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.10, 0.10, d + 0.10), hazardMat);
      hazBand.position.y = armH - 0.22;

      // Racked rifle silhouettes visible on front face
      const rifleCount = Math.max(2, Math.min(4, Math.floor(w * 2)));
      for (let i = 0; i < rifleCount; i++) {
        const rx = rifleCount === 1 ? 0 : (i / (rifleCount - 1) - 0.5) * (w * 0.65);
        const rifle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, armH * 0.56, 6), gunMat);
        rifle.position.set(rx, armH * 0.45, d * 0.26);
        group.add(rifle);
      }

      // Vertical front cage bars
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, armH * 0.78, 5), cageMat);
        bar.position.set((i / 2) * (w * 0.44), armH * 0.44, d * 0.44);
        group.add(bar);
      }

      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 8), beaconMat);
      beacon.name = '__no_outline__';
      beacon.position.y = armH + 0.09;
      const glow = new THREE.PointLight(0xf59e0b, 3.6, 6.0, 1.6);
      glow.position.set(0, armH + 0.35, 0.3);

      group.add(body, header, hazBand, beacon, glow);

      handle.setDestroyed = () => {
        beaconMat.color.setHex(0x4ade80);
        glow.color.setHex(0x4ade80);
        glow.intensity = 1.2;
        handle.setHighlighted(null);
      };
      break;
    }

    case 'lamp_pole': {
      // Sodium streetlamp inspired by ethanplusai/zombies/src/level/props/lamp.js
      const footMat = makeStdMat(0xd99b26, 0.72, 0.1);
      const galvMat = makeStdMat(0x7c8a96, 0.44, 0.68);
      const lensMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      const poleH = Math.max(5.8, h || 6.8);
      const reach = 1.65;

      const footing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.52, 10), footMat);
      footing.position.y = 0.26;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.08, 10), galvMat);
      collar.position.y = 0.54;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.11, poleH - 0.58, 10), galvMat);
      shaft.position.y = 0.58 + (poleH - 0.58) * 0.5;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, reach, 7), galvMat);
      arm.rotation.z = Math.PI * 0.5 - 0.12;
      arm.position.set(reach * 0.48, poleH + 0.08, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.32), galvMat);
      head.position.set(reach, poleH + 0.12, 0);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.22), lensMat);
      lens.name = '__no_outline__';
      lens.position.set(reach, poleH + 0.02, 0);

      // Soft warm sodium glow pool on the ground beneath the lantern
      const poolGeo = new THREE.CircleGeometry(4.4, 24);
      poolGeo.rotateX(-Math.PI * 0.5);
      const poolMat = new THREE.MeshBasicMaterial({
        color: 0xffa63d,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.name = '__no_outline__';
      pool.position.set(reach * 0.92, 0.04, 0);

      // Soft additive volumetric sodium light shaft cone (toggles off on shoot-out / blackout!)
      const shaftGeo = new THREE.ConeGeometry(2.6, poleH, 16, 1, true);
      const shaftMat = new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.085,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const lightShaft = new THREE.Mesh(shaftGeo, shaftMat);
      lightShaft.name = '__no_outline__';
      lightShaft.position.set(reach * 0.96, poleH * 0.5, 0);

      group.add(footing, collar, shaft, arm, head, lens, pool, lightShaft);

      const setLampLit = (lit: boolean) => {
        lensMat.color.setHex(lit ? 0xffb347 : 0x262d38);
        pool.visible = lit;
        lightShaft.visible = lit;
      };
      handle.setGeneratorActive = setLampLit;
      handle.setDestroyed = () => setLampLit(false);
      break;
    }

    case 'intel_log': {
      // Discoverable Haven Valley lore clipboard & field radio (zero extra PointLights!)
      const deskMat = makeToonMat(0x475569);
      const boardMat = makeToonMat(0xd97706);
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const ped = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.55, w), Math.max(0.85, h * 0.85), Math.max(0.45, d)), deskMat);
      ped.position.y = Math.max(0.42, h * 0.42);
      addStylizedOutline(ped, 0.015, 0x0d1524);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.48), boardMat);
      board.position.set(0, Math.max(0.88, h * 0.88), 0);
      board.rotation.y = 0.25;
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.34), glowMat);
      screen.name = '__no_outline__';
      screen.position.set(0, Math.max(0.92, h * 0.92), 0);
      screen.rotation.y = 0.25;
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
      beacon.name = '__no_outline__';
      beacon.position.set(0, Math.max(1.38, h + 0.42), 0);
      beacon.userData.radioBeacon = true;
      group.add(ped, board, screen, beacon);
      handle.setDestroyed = () => {
        glowMat.color.setHex(0x334155);
        beacon.visible = false;
        handle.setHighlighted(null);
      };
      break;
    }

    default:
      return false;
  }
  return true;
}
