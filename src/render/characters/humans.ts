import * as THREE from 'three';
import type { HumanArchetype, WeaponId } from '../../types';
import type { AnimatedRig, RigAnimState } from '../props/shared';
import {
  addInkOutlines,
  enableCharShadows,
  getFabricTex,
  getSkinTex,
  makeCharMat,
} from './materials';
import {
  attachCharHealthBar,
  attachCharHighlight,
  buildArticulatedArm,
  buildArticulatedLeg,
  buildExpressiveHead,
  buildGunProps,
  makeSculptedTorsoGeo,
} from './rigCore';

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
