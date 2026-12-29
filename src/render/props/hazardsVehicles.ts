import * as THREE from 'three';
import type { ObstacleDef } from '../../types';
import {
} from '../textures';
import { addStylizedOutline, makeToonMat, type ObstacleMeshHandle } from './shared';

export function buildHazardObstacle(def: ObstacleDef, group: THREE.Group, handle: ObstacleMeshHandle): boolean {
  const { w, d, h } = def;
  switch (def.kind) {
    case 'propane': {
      const redMat = makeToonMat(0x9b2c2c);
      const stripeMat = makeToonMat(0xc99a2e);
      const brassMat = makeToonMat(0xd47e24);

      const intact = new THREE.Group();
      const radius = Math.max(0.28, Math.min(w, d) * 0.45);
      const cylH = Math.max(0.75, h * 0.75);

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, cylH, 12), redMat);
      cyl.position.y = cylH * 0.5 + 0.06;
      addStylizedOutline(cyl, 0.016, 0x0d1524);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        redMat
      );
      dome.position.y = cylH + 0.06;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(radius + 0.016, radius + 0.016, 0.15, 12),
        stripeMat
      );
      band.position.y = cylH * 0.58;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 8), brassMat);
      valve.position.y = cylH + radius + 0.06;
      intact.add(cyl, dome, band, valve);

      const scorch = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.6, radius * 1.8, 0.04, 12),
        makeToonMat(0x1b212c)
      );
      scorch.position.y = 0.02;
      scorch.visible = false;

      group.add(intact, scorch);

      handle.setDestroyed = () => {
        intact.visible = false;
        scorch.visible = true;
        handle.setHighlighted(null);
      };
      break;
    }

    case 'vehicle': {
      const vehPalette = [0x3d4d42, 0x394b5e, 0x633b33, 0x2f3540];
      const vehColor = vehPalette[Math.abs(Math.round(def.x * 7 + def.z * 13)) % vehPalette.length];
      const bodyMat = new THREE.MeshStandardMaterial({
        color: vehColor,
        roughness: 0.78,
        metalness: 0.25,
      });
      const cabinGlass = new THREE.MeshStandardMaterial({
        color: 0x111a26,
        roughness: 0.2,
        metalness: 0.65,
      });
      const tireMat = makeToonMat(0x161a22);
      const bumperMat = makeToonMat(0x3a4350);
      const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
      const hazardMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

      const isAlongZ = d >= w;
      const len = Math.max(w, d);
      const wid = Math.min(w, d);

      const rig = new THREE.Group();
      if (!isAlongZ) rig.rotation.y = Math.PI / 2;
      group.add(rig);

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.94, h * 0.46, len * 0.96), bodyMat);
      chassis.position.y = h * 0.36;
      addStylizedOutline(chassis, 0.02, 0x0d1524);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.84, h * 0.42, len * 0.46), bodyMat);
      cabin.position.set(0, h * 0.74, len * 0.06);
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.86, h * 0.30, len * 0.48), cabinGlass);
      windshield.position.set(0, h * 0.74, len * 0.06);

      const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.98, 0.18, 0.18), bumperMat);
      frontBumper.position.set(0, 0.28, len * 0.48);
      const rearBumper = frontBumper.clone();
      rearBumper.position.z = -len * 0.48;

      const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.06), headLightMat);
      hlL.position.set(wid * 0.32, h * 0.42, len * 0.49);
      const hlR = hlL.clone();
      hlR.position.x = -wid * 0.32;

      const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), tailLightMat);
      tlL.position.set(wid * 0.32, h * 0.42, -len * 0.49);
      const tlR = tlL.clone();
      tlR.position.x = -wid * 0.32;

      // Blinking amber hazard lights (animated zero-alloc in LevelSession.updateObstacles)
      const hazL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.08), hazardMat);
      hazL.name = '__no_outline__';
      hazL.position.set(wid * 0.43, h * 0.42, len * 0.49);
      hazL.userData.hazardBlink = true;
      const hazR = hazL.clone();
      hazR.position.x = -wid * 0.43;
      hazR.userData.hazardBlink = true;
      const hazRearL = hazL.clone();
      hazRearL.position.set(wid * 0.43, h * 0.42, -len * 0.49);
      hazRearL.userData.hazardBlink = true;
      const hazRearR = hazL.clone();
      hazRearR.position.set(-wid * 0.43, h * 0.42, -len * 0.49);
      hazRearR.userData.hazardBlink = true;

      rig.add(
        chassis,
        cabin,
        windshield,
        frontBumper,
        rearBumper,
        hlL,
        hlR,
        tlL,
        tlR,
        hazL,
        hazR,
        hazRearL,
        hazRearR
      );

      const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, tireMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx * (wid * 0.46), 0.32, sz * (len * 0.30));
          rig.add(wheel);
        }
      }
      break;
    }

    case 'campfire': {
      // Far Cry 3 Outpost Campfire: river stone ring, stacked charred logs, glowing embers,
      // stylized layered flame cones, and weathered wooden log benches nearby!
      const stoneMat = makeToonMat(0x6c7888);
      const logMat = makeToonMat(0x4a3322);
      const charMat = makeToonMat(0x2c2018);
      const benchMat = makeToonMat(0x7c5838);

      const stoneGeo = new THREE.DodecahedronGeometry(0.18, 0);
      const ringRadius = Math.max(0.68, Math.min(w, d) * 0.42);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const stone = new THREE.Mesh(stoneGeo, stoneMat);
        stone.position.set(Math.cos(ang) * ringRadius, 0.11, Math.sin(ang) * ringRadius);
        stone.scale.set(1.15, 0.72, 1.0);
        stone.rotation.set(i * 0.7, ang, i * 0.4);
        addStylizedOutline(stone, 0.015, 0x0d1524);
        group.add(stone);
      }

      // Glowing ember ash bed
      const emberBed = new THREE.Mesh(
        new THREE.CylinderGeometry(ringRadius * 0.85, ringRadius * 0.9, 0.08, 12),
        new THREE.MeshBasicMaterial({ color: 0xea580c })
      );
      emberBed.position.y = 0.05;
      group.add(emberBed);

      // Stacked crossed firewood logs
      const logGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.92, 8);
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(logGeo, i % 2 === 0 ? logMat : charMat);
        const a = (i / 4) * Math.PI + 0.3;
        log.position.set(Math.cos(a) * 0.08, 0.24, Math.sin(a) * 0.08);
        log.rotation.z = Math.PI * 0.38;
        log.rotation.y = a;
        group.add(log);
      }

      // Stylized multi-layered indie flame cones (outer orange + mid golden + bright core)
      const outerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.36, 0.95, 7),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
      );
      outerFlame.name = '__no_outline__';
      outerFlame.position.y = 0.56;

      const midFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.74, 7),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.94 })
      );
      midFlame.name = '__no_outline__';
      midFlame.position.set(0.06, 0.50, -0.05);
      midFlame.rotation.z = -0.12;

      const coreFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.48, 6),
        new THREE.MeshBasicMaterial({ color: 0xfef9c3 })
      );
      coreFlame.name = '__no_outline__';
      coreFlame.position.set(-0.04, 0.36, 0.04);
      group.add(outerFlame, midFlame, coreFlame);

      // Two rustic log benches positioned neatly beside the fire ring
      const benchGeo = new THREE.CylinderGeometry(0.16, 0.17, 1.35, 8);
      const bench1 = new THREE.Mesh(benchGeo, benchMat);
      bench1.rotation.z = Math.PI / 2;
      bench1.position.set(0, 0.18, ringRadius + 0.85);
      addStylizedOutline(bench1, 0.016, 0x0d1524);

      const bench2 = new THREE.Mesh(benchGeo, benchMat);
      bench2.rotation.x = Math.PI / 2;
      bench2.position.set(-(ringRadius + 0.88), 0.18, -0.1);
      addStylizedOutline(bench2, 0.016, 0x0d1524);
      group.add(bench1, bench2);
      break;
    }

    case 'feral_cage': {
      // Far Cry 3-style military holding pen trapping a restless feral zombie!
      // Shoot the amber padlock, interact (UNLOCK CAGE), or smash with Bruce / C4!
      const frameMat = makeToonMat(0x3a4654);
      const barMat = makeToonMat(0x64748b);
      const warnMat = makeToonMat(0xf59e0b);
      const lockMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const ch = Math.max(2.1, h || 2.2);

      // Steel corner posts + top & bottom frame
      const postGeo = new THREE.BoxGeometry(0.11, ch, 0.11);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(postGeo, frameMat);
          post.position.set(sx * (w * 0.46), ch * 0.5, sz * (d * 0.46));
          addStylizedOutline(post, 0.014, 0x0d1524);
          group.add(post);
        }
      }
      const roofPlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.1, d + 0.12), frameMat);
      roofPlate.position.y = ch + 0.03;
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.08, d + 0.1), makeToonMat(0x232b36));
      basePlate.position.y = 0.04;
      const hazBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.12, d + 0.14), warnMat);
      hazBand.position.y = ch - 0.12;
      group.add(roofPlate, basePlate, hazBand);

      // Side & back vertical iron bars
      const barGeo = new THREE.CylinderGeometry(0.025, 0.025, ch, 6);
      for (let i = -2; i <= 2; i++) {
        const bx = (i / 2) * (w * 0.38);
        const backBar = new THREE.Mesh(barGeo, barMat);
        backBar.position.set(bx, ch * 0.5, -d * 0.46);
        group.add(backBar);
      }
      for (let i = -1; i <= 1; i++) {
        const bz = i * (d * 0.28);
        for (const sx of [-1, 1]) {
          const sBar = new THREE.Mesh(barGeo, barMat);
          sBar.position.set(sx * (w * 0.46), ch * 0.5, bz);
          group.add(sBar);
        }
      }

      // Hinged front door with bright shootable amber padlock
      const doorPivot = new THREE.Group();
      doorPivot.position.set(-w * 0.46, 0, d * 0.46);
      for (let i = 0; i < 4; i++) {
        const dBar = new THREE.Mesh(barGeo, barMat);
        dBar.position.set(w * 0.16 + i * (w * 0.2), ch * 0.5, 0);
        doorPivot.add(dBar);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.08, 0.06), frameMat);
      cross.position.set(w * 0.45, ch * 0.52, 0);
      const padlock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.14), lockMat);
      padlock.name = '__no_outline__';
      padlock.position.set(w * 0.84, ch * 0.52, 0.08);
      const lockBeacon = new THREE.PointLight(0xfacc15, 2.2, 4.2, 1.8);
      lockBeacon.position.set(w * 0.84, ch * 0.65, 0.35);
      doorPivot.add(cross, padlock, lockBeacon);
      group.add(doorPivot);

      // Restless captive feral silhouette inside (hidden once gate opens)
      const captive = new THREE.Group();
      const cSkin = makeToonMat(0x7c8f78);
      const cRag = makeToonMat(0x4b5563);
      const cTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 8), cRag);
      cTorso.position.set(0, 0.95, 0);
      cTorso.rotation.x = 0.28;
      const cHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), cSkin);
      cHead.position.set(0, 1.38, 0.14);
      const cEyeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const cEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), cEyeMat);
      cEyeL.position.set(0.06, 1.4, 0.27);
      const cEyeR = cEyeL.clone();
      cEyeR.position.x = -0.06;
      captive.add(cTorso, cHead, cEyeL, cEyeR);
      captive.userData.captiveSway = true;
      group.add(captive);

      const openCage = (open: boolean) => {
        doorPivot.rotation.y = open ? -1.85 : 0;
        padlock.visible = !open;
        lockBeacon.intensity = open ? 0 : 2.2;
        captive.visible = !open;
        if (open) handle.setHighlighted(null);
      };
      handle.setGateOpen = openCage;
      handle.setDestroyed = () => openCage(true);
      break;
    }

    case 'oil_slick': {
      // Iridescent dark fuel puddle + pre-allocated flickering flame cones (ZERO alloc on ignite!)
      const rad = Math.max(1.4, Math.max(w, d) * 0.5);
      const puddleGeo = new THREE.CircleGeometry(rad, 18);
      puddleGeo.rotateX(-Math.PI * 0.5);
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x161926,
        emissive: 0x1e293b,
        emissiveIntensity: 0.35,
        roughness: 0.12,
        metalness: 0.85,
        transparent: true,
        opacity: 0.92,
      });
      const puddle = new THREE.Mesh(puddleGeo, puddleMat);
      puddle.name = '__no_outline__';
      puddle.position.y = 0.035;

      // Subtle oily iridescent rainbow sheen ring
      const sheenGeo = new THREE.RingGeometry(rad * 0.55, rad * 0.85, 18);
      sheenGeo.rotateX(-Math.PI * 0.5);
      const sheenMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const sheen = new THREE.Mesh(sheenGeo, sheenMat);
      sheen.name = '__no_outline__';
      sheen.position.y = 0.04;

      // Red leaky jerrycan prop at edge so players instantly read "SHOOTABLE FUEL!"
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.18), makeToonMat(0xdc2626));
      can.position.set(rad * 0.45, 0.19, -rad * 0.35);
      can.rotation.z = 0.35;
      addStylizedOutline(can, 0.012, 0x0d1524);

      // Pre-allocated fire cluster (visible only while ignited via setGeneratorActive(true)!)
      const fireGroup = new THREE.Group();
      fireGroup.visible = false;
      fireGroup.userData.oilFireGroup = true;
      const outerFlameMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      });
      const innerFlameMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const flamePts = [
        [0, 0],
        [rad * 0.42, rad * 0.2],
        [-rad * 0.38, rad * 0.28],
        [rad * 0.15, -rad * 0.42],
        [-rad * 0.35, -rad * 0.3],
      ];
      for (const [fx, fz] of flamePts) {
        const fOuter = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.25, 6), outerFlameMat);
        fOuter.name = '__no_outline__';
        fOuter.position.set(fx, 0.62, fz);
        const fInner = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.82, 5), innerFlameMat);
        fInner.name = '__no_outline__';
        fInner.position.set(fx, 0.44, fz);
        fireGroup.add(fOuter, fInner);
      }
      const fireLight = new THREE.PointLight(0xf97316, 0, rad * 3.8, 1.5);
      fireLight.position.y = 1.1;

      group.add(puddle, sheen, can, fireGroup, fireLight);

      handle.setGeneratorActive = (lit: boolean) => {
        fireGroup.visible = lit;
        fireLight.intensity = lit ? 4.8 : 0;
        if (lit) {
          sheenMat.color.setHex(0xf97316);
          sheenMat.opacity = 0.28;
        } else {
          sheenMat.color.setHex(0x38bdf8);
          sheenMat.opacity = 0.14;
        }
      };
      handle.setDestroyed = () => {
        fireGroup.visible = false;
        fireLight.intensity = 0;
        puddleMat.color.setHex(0x0c0e14);
        sheenMat.opacity = 0.04;
        handle.setHighlighted(null);
      };
      break;
    }
    default:
      return false;
  }
  return true;
}
