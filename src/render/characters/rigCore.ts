import * as THREE from 'three';
import { makeCharMat } from './materials';

export interface LimbRig {
  upper: THREE.Group;
  lower: THREE.Group;
}

export function makeSculptedLimbGeo(rTop: number, rMid: number, rBot: number, len: number): THREE.LatheGeometry {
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

export function makeSculptedTorsoGeo(topR: number, botR: number, h: number): THREE.LatheGeometry {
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




export function buildArticulatedArm(opts: {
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

export function buildArticulatedLeg(opts: {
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

export function buildExpressiveHead(opts: {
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

export function attachCharHighlight(group: THREE.Group): (colorHex: number | null) => void {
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

export function attachCharHealthBar(group: THREE.Group, yHeight: number): (ratio: number, visible: boolean) => void {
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

export function buildGunProps(): { pistol: THREE.Group; shotgun: THREE.Group } {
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
