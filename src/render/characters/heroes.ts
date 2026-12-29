import * as THREE from 'three';
import type { ZombieClass } from '../../types';
import type { AnimatedRig, RigAnimState } from '../props/shared';
import { createToonGradientMap } from '../textures';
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
  makeSculptedTorsoGeo,
  type LimbRig,
} from './rigCore';

export function buildHeroCosmeticMeshes(
  zClass: ZombieClass,
  head: THREE.Group,
  torso: THREE.Group,
  leftArm: LimbRig,
  rightArm: LimbRig
): Map<string, THREE.Object3D[]> {
  const map = new Map<string, THREE.Object3D[]>();
  const reg = (id: string, ...objs: THREE.Object3D[]) => {
    for (const o of objs) {
      o.visible = false;
      addInkOutlines(o, 0.011);
      enableCharShadows(o);
    }
    map.set(id, objs);
  };

  const steelMat = makeCharMat(0x475569, undefined, { roughness: 0.4, metalness: 0.78 });
  const goldMat = makeCharMat(0xeab308, undefined, { roughness: 0.35, metalness: 0.72 });
  const darkMat = makeCharMat(0x181c24, undefined, { roughness: 0.72, metalness: 0.3 });

  if (zClass === 'normie') {
    // 1. barbed_crown: Barbed wire halo around skull
    const crown = new THREE.Group();
    const wire = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.014, 6, 16), steelMat);
    wire.rotation.x = Math.PI * 0.46;
    wire.position.set(0, 0.28, 0.01);
    crown.add(wire);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const barb = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.065, 4), steelMat);
      barb.position.set(Math.cos(a) * 0.165, 0.295, Math.sin(a) * 0.165 + 0.01);
      barb.rotation.z = -Math.cos(a) * 0.7;
      barb.rotation.x = Math.sin(a) * 0.7;
      crown.add(barb);
    }
    head.add(crown);
    reg('barbed_crown', crown);

    // 2. dog_collar: Spiked leather & chain collar + dangling leash
    const collarGrp = new THREE.Group();
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.026, 6, 14), makeCharMat(0x7f1d1d));
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.52, 0.02);
    collarGrp.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 5), steelMat);
      sp.position.set(Math.cos(a) * 0.15, 0.52, Math.sin(a) * 0.15 + 0.02);
      sp.rotation.z = -Math.cos(a) * Math.PI * 0.5;
      collarGrp.add(sp);
    }
    torso.add(collarGrp);
    reg('dog_collar', collarGrp);

    // 3. hood_gold: Gold-trimmed raider shoulder pads + glowing crown visor strip
    const goldGrp = new THREE.Group();
    for (const s of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), goldMat);
      pad.scale.set(1.0, 0.55, 1.15);
      pad.position.set(s * 0.25, 0.5, 0);
      goldGrp.add(pad);
    }
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), goldMat);
    chestPlate.position.set(0, 0.38, 0.18);
    goldGrp.add(chestPlate);
    torso.add(goldGrp);
    reg('hood_gold', goldGrp);
  } else if (zClass === 'crawler') {
    // 1. gasmask: Cracked industrial respirator mask on face
    const maskGrp = new THREE.Group();
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.11, 8), darkMat);
    snout.rotation.x = Math.PI * 0.55;
    snout.position.set(0, 0.14, 0.16);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 8), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(s * 0.055, 0.21, 0.145);
      lens.userData.noOutline = true;
      maskGrp.add(lens);
    }
    maskGrp.add(snout);
    head.add(maskGrp);
    reg('gasmask', maskGrp);

    // 2. vent_blades: Jagged scrap wrist blades strapped to both forearms
    const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.085), steelMat);
    bladeL.position.set(0.075, -0.26, 0.04);
    const bladeR = bladeL.clone();
    bladeR.position.x = -0.075;
    leftArm.lower.add(bladeL);
    rightArm.lower.add(bladeR);
    reg('vent_blades', bladeL, bladeR);

    // 3. neon_spines: Bio-luminescent cyan dorsal spikes along Vent's back
    const spines = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.18 - i * 0.02, 5), glowMat);
      spike.rotation.x = -Math.PI * 0.48;
      spike.position.set(0, 0.1 + i * 0.11, -0.17);
      spines.add(spike);
    }
    torso.add(spines);
    reg('neon_spines', spines);
  } else if (zClass === 'skittish') {
    // 1. nvg_goggles: Tri-lens glowing emerald/violet night-vision goggles
    const nvg = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 14), darkMat);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0, 0.21, 0.01);
    const gMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });
    for (const [ox, oy] of [[-0.055, 0.21], [0.055, 0.21], [0, 0.255]]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.085, 8), darkMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(ox, oy, 0.15);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 8), gMat);
      lens.position.set(ox, oy, 0.194);
      lens.userData.noOutline = true;
      nvg.add(tube, lens);
    }
    nvg.add(strap);
    head.add(nvg);
    reg('nvg_goggles', nvg);

    // 2. spark_hood: Twin Tesla copper arc antennas on Twitch's back pack
    const tesla = new THREE.Group();
    const copperMat = makeCharMat(0xb45309, undefined, { roughness: 0.35, metalness: 0.78 });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xe9d5ff });
    for (const s of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.42, 6), copperMat);
      rod.position.set(s * 0.11, 0.58, -0.2);
      rod.rotation.z = s * -0.22;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), sparkMat);
      orb.position.set(s * 0.155, 0.78, -0.2);
      orb.userData.noOutline = true;
      tesla.add(rod, orb);
    }
    torso.add(tesla);
    reg('spark_hood', tesla);

    // 3. copper_crown: Salvaged copper circuit crown + brass shoulder guard
    const crown = new THREE.Group();
    const copperMat2 = makeCharMat(0xd97706, undefined, { roughness: 0.32, metalness: 0.8 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.155, 0.075, 8, 1, true), copperMat2);
    ring.position.set(0, 0.29, 0.01);
    crown.add(ring);
    head.add(crown);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.2), copperMat2);
    pauldron.position.set(0.24, 0.46, 0);
    pauldron.rotation.z = -0.3;
    torso.add(pauldron);
    reg('copper_crown', crown, pauldron);
  } else if (zClass === 'brute') {
    // 1. riot_helm: Cracked tactical riot helmet with lifted polycarbonate shield
    const helm = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), darkMat);
    dome.position.set(0, 0.26, 0);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.205, 0.205, 0.13, 10, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
      new THREE.MeshStandardMaterial({ color: 0xf97316, transparent: true, opacity: 0.55, roughness: 0.15, side: THREE.DoubleSide })
    );
    visor.position.set(0, 0.23, 0.03);
    helm.add(dome, visor);
    head.add(helm);
    reg('riot_helm', helm);

    // 2. steel_chains: Heavy iron chain mantle draped across Bruce's massive chest
    const chains = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 6, 10), steelMat);
      const t = (i / 6) * 2 - 1;
      link.position.set(t * 0.36, 0.58 - Math.cos(t * 1.1) * 0.16, 0.28);
      link.rotation.y = (i % 2) * Math.PI * 0.45;
      chains.add(link);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.07), goldMat);
    lock.position.set(0, 0.38, 0.31);
    chains.add(lock);
    torso.add(chains);
    reg('steel_chains', chains);

    // 3. war_spikes: Brutal welded rebar shoulder spikes + glowing amber furnace chest grate
    const spikes = new THREE.Group();
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.26, 5), steelMat);
        sp.position.set(s * (0.42 + j * 0.04), 0.76 - j * 0.05, (j - 1) * 0.11);
        sp.rotation.z = s * -0.55;
        spikes.add(sp);
      }
    }
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.18, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.6 })
    );
    core.position.set(0, 0.46, 0.32);
    spikes.add(core);
    torso.add(spikes);
    reg('war_spikes', spikes);
  } else if (zClass === 'kamikaze') {
    // 1. hazard_cone: Impaled orange traffic cone jammed onto Boomer's head!
    const cone = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.26), makeCharMat(0xf97316));
    base.position.set(0, 0.31, 0);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), makeCharMat(0xf97316));
    body.position.set(0, 0.48, 0);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.078, 0.07, 8), makeCharMat(0xf8fafc));
    stripe.position.set(0, 0.46, 0);
    cone.rotation.z = 0.22;
    cone.add(base, body, stripe);
    head.add(cone);
    reg('hazard_cone', cone);

    // 2. flare_pack: Triple burning red road-flares strapped across chest
    const flares = new THREE.Group();
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let i = -1; i <= 1; i++) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 7), makeCharMat(0xdc2626));
      stick.position.set(i * 0.11, 0.44, 0.27);
      stick.rotation.z = i * 0.18;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 7, 6), flameMat);
      tip.position.set(i * 0.09, 0.56, 0.27);
      tip.userData.noOutline = true;
      flares.add(stick, tip);
    }
    torso.add(flares);
    reg('flare_pack', flares);

    // 3. molten_core: Exposed glowing magma ribcage + blazing crown vents
    const core = new THREE.Group();
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xef4444,
      emissiveIntensity: 2.0,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), magmaMat);
    orb.position.set(0, 0.34, 0.18);
    core.add(orb);
    for (let i = -1; i <= 1; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 5, 12, Math.PI), makeCharMat(0xe5dec9));
      rib.position.set(0, 0.24 + (i + 1) * 0.09, 0.14);
      rib.rotation.x = Math.PI * 0.5;
      core.add(rib);
    }
    torso.add(core);
    reg('molten_core', core);
  }

  return map;
}

export function createBespokeZombieRig(zClass: ZombieClass, initialCosmetic = 'default'): AnimatedRig {
  if (zClass === 'crawler') {
    return createLeglessVentRig(initialCosmetic);
  }

  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const isBrute = zClass === 'brute';
  const isTwitch = zClass === 'skittish';
  const isBoomer = zClass === 'kamikaze';

  const scale = isBrute ? 1.34 : isTwitch ? 0.88 : isBoomer ? 1.06 : 1.0;

  const skinMap = isBrute
    ? getSkinTex('z_brute', '#949888', '#7c2d12', true)
    : isTwitch
      ? getSkinTex('z_twitch', '#857f9a', '#4c1d95', true)
      : isBoomer
        ? getSkinTex('z_boomer', '#9e6262', '#dc2626', true)
        : getSkinTex('z_hound', '#889a84', '#5b1e24', true);

  const skinMat = makeCharMat(0xffffff, skinMap);
  const eyeHex = isBrute ? 0xf97316 : isTwitch ? 0xc084fc : isBoomer ? 0xff4444 : 0x4ade80;

  const torsoMap = isBrute
    ? getFabricTex('brute_riot', '#2c333f', '#f97316', 'riot')
    : isTwitch
      ? getFabricTex('twitch_poncho', '#2c2542', '#4c3e75', 'hoodie')
      : isBoomer
        ? getFabricTex('boomer_bio', '#7f1d1d', '#ef4444', 'bio')
        : getFabricTex('hound_hood', '#4f5d47', '#323d2d', 'hoodie');

  const torsoMat = makeCharMat(0xffffff, torsoMap, { roughness: isBrute ? 0.65 : 0.88 });
  const pantsMat = makeCharMat(isBrute ? 0x262f3b : isTwitch ? 0x1e1b2e : 0x2d3a4a);
  const bootMat = makeCharMat(0x231d19);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92 * scale;
  root.add(pelvis);

  const hips = new THREE.Mesh(
    new THREE.SphereGeometry((isBrute ? 0.25 : isBoomer ? 0.24 : 0.175) * scale, 10, 8),
    pantsMat
  );
  hips.scale.set(1.12, 0.72, 0.88);
  pelvis.add(hips);

  const torso = new THREE.Group();
  torso.position.y = 0.05 * scale;
  pelvis.add(torso);

  const chestH = (isBrute ? 0.6 : 0.52) * scale;
  const topR = (isBrute ? 0.36 : isBoomer ? 0.3 : isTwitch ? 0.19 : 0.22) * scale;
  const botR = (isBrute ? 0.24 : isBoomer ? 0.28 : 0.165) * scale;
  const ribcage = new THREE.Mesh(
    makeSculptedTorsoGeo(topR, botR, chestH),
    torsoMat
  );
  ribcage.scale.set(1.08, 1.0, isBoomer ? 1.04 : isBrute ? 0.88 : 0.76);
  torso.add(ribcage);

  // Class-specific unmistakable asymmetric anatomical & silhouette gear!
  const pulseMeshes: THREE.Mesh[] = [];
  if (zClass === 'normie') {
    // HOUND: Torn olive hoodie cowl + asymmetric ragged drape + exposed rib gashes
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.18, 9), torsoMat);
    hem.scale.set(1.06, 1, 0.76);
    hem.position.y = -0.02;
    const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.056, 7, 12), torsoMat);
    cowl.rotation.x = Math.PI * 0.52;
    cowl.position.set(0, chestH * 0.98, -0.01);
    const tailDrape = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 6), torsoMat);
    tailDrape.position.set(0.14, chestH * 0.58, -0.14);
    tailDrape.rotation.z = -0.35;
    tailDrape.rotation.x = 0.24;
    const tear = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.04), skinMat);
    tear.position.set(0.04, 0.31, 0.15);
    torso.add(hem, cowl, tailDrape, tear);
  } else if (zClass === 'skittish') {
    // TWITCH: Tattered violet poncho + tri-lens headlamp + glowing hip EMP coil
    const poncho = new THREE.Mesh(new THREE.ConeGeometry(0.39 * scale, 0.58 * scale, 9, 1, true), torsoMat);
    poncho.position.set(0, chestH * 0.44, 0);
    poncho.rotation.z = 0.06;
    torso.add(poncho);

    const empPack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.14), makeCharMat(0x1f2433));
    empPack.position.set(0, 0.3, -0.2);
    const coilMat = new THREE.MeshToonMaterial({
      color: 0xa78bfa,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.7,
      gradientMap: createToonGradientMap(),
    });
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8), coilMat);
    coil.position.set(0, 0.34, -0.28);
    // Asymmetric glowing hip EMP coil
    const hipCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.22, 8), coilMat);
    hipCoil.position.set(0.26, 0.06, 0.06);
    hipCoil.rotation.z = -0.28;
    pulseMeshes.push(coil, hipCoil);
    torso.add(empPack, coil, hipCoil);
  } else if (zClass === 'brute') {
    // BRUCE: Massive hunched trapezius + 1.28x asymmetric riveted left pauldron + steel collar band
    const hunch = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), skinMat);
    hunch.scale.set(1.18, 0.78, 0.94);
    hunch.position.set(0, chestH * 0.94, -0.08);
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.24 * 1.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.68),
      makeCharMat(0x334155)
    );
    pauldron.position.set(-0.48, chestH * 0.9, 0.04);
    pauldron.rotation.z = 0.58;
    // Steel bolt rivets around oversized left pauldron
    const rivetMat = makeCharMat(0xeab308);
    for (let i = 0; i < 4; i++) {
      const riv = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), rivetMat);
      const a = (i / 3 - 0.5) * 1.4;
      riv.position.set(Math.sin(a) * 0.25, 0.12, Math.cos(a) * 0.23);
      pauldron.add(riv);
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.13, 0.54), makeCharMat(0xf97316));
    band.position.set(0, chestH * 0.48, 0);
    torso.add(hunch, pauldron, band);
  } else if (zClass === 'kamikaze') {
    // BOOMER: Swollen belly + extra glowing blistered pustules + asymmetric hazard canisters
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 11, 9), torsoMat);
    belly.scale.set(1.08, 0.94, 1.18);
    belly.position.set(0, 0.26, 0.09);
    torso.add(belly);

    const pustuleMat = new THREE.MeshToonMaterial({
      color: 0xfca5a5,
      emissive: 0xef4444,
      emissiveIntensity: 1.9,
      gradientMap: createToonGradientMap(),
    });
    for (const [px, py, pz, r] of [
      [0.2, 0.4, 0.25, 0.095],
      [-0.18, 0.26, 0.29, 0.105],
      [0.06, 0.17, 0.34, 0.082],
      [-0.24, 0.48, 0.14, 0.088],
      [0.14, 0.52, 0.18, 0.072],
      [-0.04, 0.44, 0.3, 0.068],
    ]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 7), pustuleMat);
      p.position.set(px, py, pz);
      pulseMeshes.push(p);
      torso.add(p);
    }

    const tankMat = makeCharMat(0xdc2626);
    const hazardCapMat = makeCharMat(0xfacc15);
    const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.54, 9), tankMat);
    tankL.position.set(-0.15, 0.4, -0.28);
    tankL.rotation.z = 0.16;
    const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.1, 0.08, 8), hazardCapMat);
    capL.position.set(-0.19, 0.69, -0.28);
    const tankR = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.42, 9), tankMat);
    tankR.position.set(0.16, 0.32, -0.26);
    tankR.rotation.z = -0.2;
    const capR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.08, 0.07, 8), makeCharMat(0x1f2937));
    capR.position.set(0.2, 0.54, -0.26);
    torso.add(tankL, capL, tankR, capR);
  }

  // Head + Jaw
  const { head, jaw } = buildExpressiveHead({
    skinMat,
    scale: isBrute ? 1.16 : isTwitch ? 0.92 : 1.0,
    isZombie: true,
    eyeHex,
    jawOpen: true,
  });
  head.position.set(0, chestH + (isBrute ? 0.02 : 0.03), isBrute ? 0.12 : 0.05);
  torso.add(head);

  // Class head silhouettes
  if (zClass === 'normie') {
    const hoodShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.185, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.66),
      torsoMat
    );
    hoodShell.rotation.x = -0.36;
    hoodShell.position.set(0, 0.2, -0.04);
    head.add(hoodShell);
  } else if (zClass === 'skittish') {
    // Oversized floppy pointed hood + tri-lens headlamp!
    const floppyHood = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.34, 8), torsoMat);
    floppyHood.rotation.x = -0.58;
    floppyHood.position.set(0, 0.28, -0.07);
    const triStrap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.015, 6, 12), makeCharMat(0x1e1b2e));
    triStrap.rotation.x = Math.PI * 0.5;
    triStrap.position.set(0, 0.2, 0.01);
    const lampLensMat = new THREE.MeshBasicMaterial({ color: 0xd8b4fe });
    for (const [lx, ly] of [[-0.05, 0.2], [0.05, 0.2], [0, 0.245]]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.05, 7), lampLensMat);
      lamp.rotation.x = Math.PI * 0.5;
      lamp.position.set(lx, ly, 0.155);
      lamp.userData.noOutline = true;
      head.add(lamp);
    }
    head.add(floppyHood, triStrap);
  } else if (zClass === 'brute') {
    // Heavy bolted iron jaw brace across Bruce's scarred skull
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.085, 0.16), makeCharMat(0x475569));
    brace.position.set(0, 0.095, 0.095);
    head.add(brace);
  }

  // Arms & Legs (Hound has longer predatory claws/reach!)
  const isHound = zClass === 'normie';
  const armR = (isBrute ? 0.125 : isTwitch ? 0.052 : 0.068) * scale;
  const leftArm = buildArticulatedArm({
    side: 1,
    x: (isBrute ? 0.4 : isBoomer ? 0.32 : 0.25) * scale,
    y: chestH * 0.88,
    upperLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.3) * scale,
    lowerLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.28) * scale,
    radius: armR,
    upperMat: torsoMat,
    lowerMat: isBrute ? skinMat : torsoMat,
    handMat: skinMat,
    clawed: true,
  });
  const rightArm = buildArticulatedArm({
    side: -1,
    x: (isBrute ? 0.4 : isBoomer ? 0.32 : 0.25) * scale,
    y: chestH * 0.88,
    upperLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.3) * scale,
    lowerLen: (isBrute ? 0.38 : isHound ? 0.34 : 0.28) * scale,
    radius: armR,
    upperMat: torsoMat,
    lowerMat: isBrute ? skinMat : torsoMat,
    handMat: skinMat,
    clawed: true,
  });
  torso.add(leftArm.upper, rightArm.upper);

  // Twitch holds crooked yellow wire cutters; Bruce wields steel cuffs + massive concrete rebar club on right forearm!
  if (zClass === 'skittish') {
    const cutter = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.05), makeCharMat(0xfacc15));
    cutter.position.set(0, -0.32 * scale, 0.09);
    cutter.rotation.x = 0.8;
    rightArm.lower.add(cutter);
  } else if (zClass === 'brute') {
    const cuffMat = makeCharMat(0x2d3748, undefined, { roughness: 0.45, metalness: 0.65 });
    const wrapMat = makeCharMat(0x1f2937);
    const knuckleMat = makeCharMat(0x94a3b8, undefined, { roughness: 0.35, metalness: 0.78 });
    const cuffL = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.135, 0.16, 8), cuffMat);
    cuffL.position.y = -0.28;
    const cuffR = cuffL.clone();
    // Dark taped armored gauntlets with iron knuckle bars replacing bare white mitten balls!
    const makeGauntlet = () => {
      const g = new THREE.Group();
      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.15, 0.19), wrapMat);
      fist.position.set(0, -0.42, 0.02);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.075, 0.055), knuckleMat);
      plate.position.set(0, -0.43, 0.115);
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.09), wrapMat);
      thumb.position.set(0.08, -0.39, 0.07);
      g.add(fist, plate, thumb);
      return g;
    };
    leftArm.lower.add(cuffL, makeGauntlet());
    rightArm.lower.add(cuffR, makeGauntlet());
    // Concrete chunk & bent rebar club strapped to Bruce's right forearm!
    const clubShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 6), makeCharMat(0x52525b));
    clubShaft.position.set(-0.04, -0.44, 0.28);
    clubShaft.rotation.x = Math.PI * 0.56;
    const clubHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), makeCharMat(0x78716c));
    clubHead.position.set(0, 0.34, 0);
    clubHead.scale.set(1.15, 0.88, 1.05);
    clubShaft.add(clubHead);
    rightArm.lower.add(clubShaft);
  }

  const legR = (isBrute ? 0.12 : isTwitch ? 0.062 : 0.078) * scale;
  const leftLeg = buildArticulatedLeg({
    side: 1,
    x: (isBrute ? 0.18 : 0.125) * scale,
    y: -0.04 * scale,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: legR,
    pantsMat,
    bootMat,
  });
  const rightLeg = buildArticulatedLeg({
    side: -1,
    x: (isBrute ? 0.18 : 0.125) * scale,
    y: -0.04 * scale,
    thighLen: 0.44 * scale,
    shinLen: 0.42 * scale,
    radius: legR,
    pantsMat,
    bootMat,
  });
  pelvis.add(leftLeg.upper, rightLeg.upper);

  addInkOutlines(group, isBrute ? 0.0095 : 0.0085);
  enableCharShadows(group);

  // Register live swappable 3D cosmetics!
  const cosmetics = buildHeroCosmeticMeshes(zClass, head, torso, leftArm, rightArm);
  const setCosmetic = (cosmeticId: string) => {
    for (const [id, objs] of cosmetics) {
      const show = id === cosmeticId;
      for (const o of objs) o.visible = show;
    }
  };
  setCosmetic(initialCosmetic);

  const setHighlighted = attachCharHighlight(group);
  const setHealthBar = attachCharHealthBar(group, (isBrute ? 2.55 : 2.02));
  const setStrainTint = (colorHex: number | null) => {
    const emissiveHex = colorHex ?? 0x000000;
    const emissiveInt = colorHex ? 0.14 : 0;
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.name === '__no_outline__') return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshStandardMaterial) {
          if (m.userData.__isPulseMat) continue;
          m.emissive.setHex(emissiveHex);
          m.emissiveIntensity = emissiveInt;
        }
      }
    });
  };
  for (const pm of pulseMeshes) {
    if (pm.material instanceof THREE.Material) pm.material.userData.__isPulseMat = true;
  }
  let phase = Math.random() * Math.PI * 2;

  return {
    group,
    setHighlighted,
    setHealthBar,
    setCosmetic,
    setStrainTint,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      // Pulse glowing pustules / EMP coils
      for (let i = 0; i < pulseMeshes.length; i++) {
        const s = 1 + Math.sin(time * (isBoomer ? 7.5 : 5.5) + i * 1.4) * 0.11;
        pulseMeshes[i].scale.setScalar(s);
      }

      if (state === 'dead') {
        pelvis.position.y += (0.2 - pelvis.position.y) * Math.min(1, step * 8);
        root.rotation.x += (-Math.PI * 0.48 - root.rotation.x) * Math.min(1, step * 8);
        return;
      }

      root.rotation.x += (0 - root.rotation.x) * Math.min(1, step * 10);
      const moving = speed > 0.12;
      if (moving) {
        phase += step * (isBrute ? 4.4 + speed * 1.4 : isTwitch ? 7.5 + speed * 2.2 : 6.0 + speed * 1.8);
      }
      const swing = moving ? Math.sin(phase) : 0;
      const baseHunch = isBrute ? 0.3 : isTwitch ? 0.44 : isBoomer ? 0.34 : 0.42;

      pelvis.position.y =
        0.92 * scale -
        (isTwitch ? 0.14 : isHound ? 0.1 : 0) +
        (moving ? Math.abs(Math.cos(phase)) * (isBrute ? 0.08 : 0.055) : Math.sin(time * 2.6) * 0.016);

      torso.rotation.x = baseHunch + (state === 'attack' ? 0.34 : 0);
      torso.rotation.z = moving ? swing * (isBrute ? 0.11 : 0.07) : Math.sin(time * 1.8) * 0.025;
      head.rotation.x = -baseHunch * 0.65;
      head.rotation.y = isTwitch
        ? Math.sin(time * 8.5) * 0.28
        : Math.sin(time * 1.7 + phase * 0.2) * 0.14;
      jaw.rotation.x = 0.2 + (state === 'attack' ? Math.abs(Math.sin(time * 14)) * 0.32 : Math.sin(time * 2.8) * 0.06);

      // Legs
      const stride = isBrute ? 0.56 : isTwitch ? 0.72 : 0.82;
      leftLeg.upper.rotation.x = swing * stride - (isTwitch ? 0.35 : 0);
      rightLeg.upper.rotation.x = -swing * stride - (isTwitch ? 0.35 : 0);
      leftLeg.lower.rotation.x = Math.max(0, -swing) * 0.68 + (isTwitch ? 0.55 : 0.12);
      rightLeg.lower.rotation.x = Math.max(0, swing) * 0.68 + (isTwitch ? 0.55 : 0.12);

      // Arms
      if (state === 'attack') {
        const slash = Math.sin(time * 16) * 0.85;
        leftArm.upper.rotation.x = -1.65 + slash;
        rightArm.upper.rotation.x = -1.65 - slash;
        leftArm.lower.rotation.x = -0.45;
        rightArm.lower.rotation.x = -0.45;
      } else if (isBoomer) {
        // Boomer clutches bloated belly / reaches out frantically
        leftArm.upper.rotation.x = -1.1 + swing * 0.32;
        rightArm.upper.rotation.x = -1.1 - swing * 0.32;
        leftArm.lower.rotation.x = -0.55;
        rightArm.lower.rotation.x = -0.55;
      } else if (isTwitch) {
        // Twitch keeps arms tight and twitchy like a nervous raccoon/saboteur
        leftArm.upper.rotation.x = -0.95 + Math.sin(time * 9) * 0.12;
        rightArm.upper.rotation.x = -1.05 - Math.sin(time * 9) * 0.12;
        leftArm.lower.rotation.x = -1.1;
        rightArm.lower.rotation.x = -1.0;
      } else {
        // Hound & Bruce reach forward hunting
        leftArm.upper.rotation.x = -1.05 - swing * 0.45;
        rightArm.upper.rotation.x = -1.05 + swing * 0.45;
        leftArm.lower.rotation.x = -0.42;
        rightArm.lower.rotation.x = -0.42;
      }
    },
  };
}

/**
 * VENT (Crawler) — Truly LEGLESS dragging torso in torn hospital scrubs!
 * Pulls itself across the floor on long clawed arms with trailing bandaged stumps.
 */
export function createLeglessVentRig(initialCosmetic = 'default'): AnimatedRig {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const skinMat = makeCharMat(0xffffff, getSkinTex('z_vent', '#7e9399', '#6e1922', true));
  const scrubMat = makeCharMat(0xffffff, getFabricTex('vent_scrubs', '#3c6e78', '#254a52', 'scrubs'));
  const bandageMat = makeCharMat(0xd6d3c7);

  // Horizontal torso hovering just off the ground (y ~ 0.28m)
  const torso = new THREE.Group();
  torso.position.set(0, 0.28, 0);
  torso.rotation.x = 1.24; // pitched nearly flat belly-down!
  root.add(torso);

  const chest = new THREE.Mesh(makeSculptedTorsoGeo(0.21, 0.17, 0.56), scrubMat);
  chest.scale.set(1.06, 1.0, 0.72);
  torso.add(chest);

  // Torn bloody waist + bandaged legless stumps (unmistakably ZERO legs!)
  const waistWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.145, 0.16, 10), bandageMat);
  waistWrap.scale.set(1.05, 1.0, 0.68);
  waistWrap.position.y = -0.05;
  torso.add(waistWrap);
  for (const s of [-1, 1]) {
    const stump = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.08, 5, 7), bandageMat);
    stump.position.set(s * 0.095, -0.15, 0);
    stump.rotation.z = s * 0.16;
    torso.add(stump);
  }

  // Exposed spine knots along back
  const boneMat = makeCharMat(0xd6cfc0);
  for (let i = 0; i < 4; i++) {
    const vert = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), boneMat);
    vert.position.set(0, 0.06 + i * 0.11, -0.13);
    torso.add(vert);
  }

  const { head, jaw } = buildExpressiveHead({
    skinMat,
    scale: 0.96,
    isZombie: true,
    eyeHex: 0x38bdf8,
    jawOpen: true,
  });
  head.position.set(0, 0.56, 0.02);
  head.rotation.x = -1.08; // cranes head up to stare forward!
  torso.add(head);

  // Long muscular dragging arms with claws
  const leftArm = buildArticulatedArm({
    side: 1,
    x: 0.24,
    y: 0.46,
    upperLen: 0.34,
    lowerLen: 0.34,
    radius: 0.062,
    upperMat: scrubMat,
    lowerMat: skinMat,
    handMat: skinMat,
    clawed: true,
  });
  const rightArm = buildArticulatedArm({
    side: -1,
    x: 0.24,
    y: 0.46,
    upperLen: 0.34,
    lowerLen: 0.34,
    radius: 0.062,
    upperMat: scrubMat,
    lowerMat: skinMat,
    handMat: skinMat,
    clawed: true,
  });
  torso.add(leftArm.upper, rightArm.upper);

  addInkOutlines(group, 0.012);
  enableCharShadows(group);

  const cosmetics = buildHeroCosmeticMeshes('crawler', head, torso, leftArm, rightArm);
  const setCosmetic = (cosmeticId: string) => {
    for (const [id, objs] of cosmetics) {
      const show = id === cosmeticId;
      for (const o of objs) o.visible = show;
    }
  };
  setCosmetic(initialCosmetic);

  const setHighlighted = attachCharHighlight(group);
  const setHealthBar = attachCharHealthBar(group, 0.95);
  const setStrainTint = (colorHex: number | null) => {
    const emissiveHex = colorHex ?? 0x000000;
    const emissiveInt = colorHex ? 0.14 : 0;
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.name === '__no_outline__') return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshStandardMaterial) {
          m.emissive.setHex(emissiveHex);
          m.emissiveIntensity = emissiveInt;
        }
      }
    });
  };
  let phase = Math.random() * Math.PI * 2;

  return {
    group,
    setHighlighted,
    setHealthBar,
    setCosmetic,
    setStrainTint,
    update(dt: number, speed: number, state: RigAnimState, time: number) {
      const step = Math.min(dt, 0.1);
      if (state === 'dead') {
        torso.position.y += (0.14 - torso.position.y) * Math.min(1, step * 8);
        torso.rotation.x += (1.52 - torso.rotation.x) * Math.min(1, step * 8);
        return;
      }
      const moving = speed > 0.08;
      if (moving) phase += step * (6.2 + speed * 2.8);
      const pull = moving ? Math.sin(phase) : Math.sin(time * 2.2) * 0.12;

      torso.position.y = 0.26 + (moving ? Math.abs(Math.cos(phase)) * 0.05 : 0);
      torso.rotation.z = moving ? pull * 0.14 : 0;
      head.rotation.y = Math.sin(time * 2.1) * 0.18;
      jaw.rotation.x = 0.22 + (state === 'attack' ? Math.abs(Math.sin(time * 16)) * 0.35 : 0);

      // Alternating crawl-pull arm strokes!
      leftArm.upper.rotation.x = -1.75 + pull * 0.68;
      rightArm.upper.rotation.x = -1.75 - pull * 0.68;
      leftArm.lower.rotation.x = -0.65 - Math.max(0, pull) * 0.45;
      rightArm.lower.rotation.x = -0.65 - Math.max(0, -pull) * 0.45;
    },
  };
}

// ============================================================================
// 2. BESPOKE 3D HUMAN RIGS (ZERO HALO VISORS — DISTINCT FACES & UNIFORMS!)
// ============================================================================
