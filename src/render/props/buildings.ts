import * as THREE from 'three';
import type { BuildingInteriorDef } from '../../types';
import {
  createClapboardSidingTexture,
  createConcreteNormalMap,
  createConcreteTexture,
  createCorrugatedRoofTexture,
  createInteriorFloorTexture,
} from '../textures';
import {
  addStylizedOutline,
  enableShadows,
  makeStdMat,
  makeToonMat,
  type BiteReticleHandle,
  type BuildingInteriorHandle,
} from './shared';

export function createBiteReticle(): BiteReticleHandle {
  const group = new THREE.Group();
  group.visible = false;

  const mat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthTest: false,
  });

  // Outer rotating diamond ring floating at chest height
  const diamond = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 4), mat);
  diamond.position.y = 1.15;
  diamond.renderOrder = 25;

  // Crisp inner lock-on corners
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.30, 4), mat);
  inner.position.y = 1.15;
  inner.renderOrder = 26;

  // Ground indicator ring under feet
  const groundRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 24), mat);
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.08;
  groundRing.renderOrder = 24;

  // Overhead small downward chevron pointer
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 4), mat);
  pointer.rotation.x = Math.PI;
  pointer.position.y = 2.22;
  pointer.renderOrder = 26;

  group.add(diamond, inner, groundRing, pointer);

  let elapsed = 0;

  return {
    group,
    update(dt: number, pos: THREE.Vector3, isStealth: boolean, visible: boolean) {
      group.visible = visible;
      if (!visible) return;

      elapsed += Math.min(dt, 0.1);
      group.position.copy(pos);

      mat.color.setHex(isStealth ? 0x4ade80 : 0xf59e0b);
      const pulse = 1.0 + Math.sin(elapsed * 8.5) * 0.09;

      diamond.rotation.z = elapsed * 2.4;
      diamond.rotation.y = elapsed * 1.5;
      diamond.scale.setScalar(pulse);

      inner.rotation.z = -elapsed * 3.2;
      inner.rotation.y = elapsed * 1.5;
      inner.scale.setScalar(1.0 / pulse);

      groundRing.scale.setScalar(0.96 + Math.sin(elapsed * 6.5) * 0.08);
      pointer.position.y = 2.22 + Math.sin(elapsed * 7.5) * 0.12;
      pointer.rotation.y = elapsed * 3.0;
    },
  };
}

/**
 * Compact military C4 demolition charge brick with glowing crimson detonator LED
 * that sticks onto weak walls, gates, generators, or alarm posts when planted.
 */
export function createC4Mesh(): THREE.Group {
  const group = new THREE.Group();

  const blockMat = makeToonMat(0x55634a);
  const strapMat = makeToonMat(0x232a34);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const brick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.12), blockMat);
  const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.20, 0.14), strapMat);
  bandL.position.x = -0.09;
  const bandR = bandL.clone();
  bandR.position.x = 0.09;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), strapMat);
  cap.position.set(0, 0.11, 0);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), ledMat);
  led.name = '__no_outline__';
  led.position.set(0, 0.02, 0.075);

  const glow = new THREE.PointLight(0xef4444, 2.5, 3.2, 1.8);
  glow.position.set(0, 0.02, 0.16);

  addStylizedOutline(brick, 0.014, 0x0d1524);
  group.add(brick, bandL, bandR, cap, led, glow);
  return group;
}

/**
 * Enterable Building Interior + Walkable/Dissolving Roof Assembly:
 * - Warm hardwood interior floor slab (y = 0.03)
 * - Hanging warm interior lamp + soft interior PointLight
 * - Detailed pitched suburban roof OR flat industrial walkable rooftop that smoothly dissolves
 *   via `setRoofOpacity(0..1)` when Alpha Z walks inside or switches to Blueprint!
 */
export function createBuildingInteriorMesh(def: BuildingInteriorDef): BuildingInteriorHandle {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);

  const { w, d, wallHeight, roofStyle } = def;

  const floorTex = createInteriorFloorTexture().clone();
  floorTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
  floorTex.needsUpdate = true;

  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.12, 0.06, d - 0.12),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  floorMesh.position.y = 0.03;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const lampX = def.lampOffset?.x ?? 0;
  const lampZ = def.lampOffset?.z ?? 0;
  const lampY = Math.max(2.15, wallHeight - 0.24);

  const lampGroup = new THREE.Group();
  lampGroup.position.set(lampX, lampY, lampZ);

  const housingMat = makeStdMat(0x2a3542, 0.52, 0.55);
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xf7efe0 });
  const rodMat = makeStdMat(0x1f2833, 0.5, 0.6);

  const fixtureLen = Math.min(2.4, Math.max(1.2, Math.min(w, d) * 0.26));
  const housing = new THREE.Mesh(new THREE.BoxGeometry(fixtureLen, 0.09, 0.34), housingMat);
  const tubeL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, fixtureLen * 0.9, 8), tubeMat);
  tubeL.rotation.z = Math.PI * 0.5;
  tubeL.position.set(0, -0.055, -0.075);
  const tubeR = tubeL.clone();
  tubeR.position.z = 0.075;
  const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), rodMat);
  rodL.position.set(-fixtureLen * 0.36, 0.14, 0);
  const rodR = rodL.clone();
  rodR.position.x = fixtureLen * 0.36;

  const interiorLight = new THREE.PointLight(
    0xffe6c4,
    4.6,
    Math.max(11, Math.hypot(w, d) * 0.95),
    1.55
  );
  interiorLight.position.y = -0.26;
  lampGroup.add(housing, tubeL, tubeR, rodL, rodR, interiorLight);
  group.add(lampGroup);

  const roofGroup = new THREE.Group();
  roofGroup.position.y = wallHeight;
  group.add(roofGroup);

  const roofMaterials: THREE.MeshStandardMaterial[] = [];
  const registerRoofMat = (mat: THREE.MeshStandardMaterial) => {
    mat.transparent = true;
    mat.opacity = 1;
    mat.depthWrite = true;
    roofMaterials.push(mat);
    return mat;
  };

  // Solid underside interior ceiling slab + structural joists (reads cleanly when looking up in FP!)
  const ceilingMat = registerRoofMat(
    new THREE.MeshStandardMaterial({
      color: 0x384556,
      roughness: 0.92,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.08, d - 0.08), ceilingMat);
  ceiling.position.y = -0.04;
  roofGroup.add(ceiling);

  const joistMat = registerRoofMat(
    new THREE.MeshStandardMaterial({
      color: 0x242e3b,
      roughness: 0.78,
      metalness: 0.32,
    })
  );
  const joistCount = Math.max(2, Math.min(5, Math.floor(w / 4.2)));
  for (let i = 1; i <= joistCount; i++) {
    const jx = -w * 0.5 + (w * i) / (joistCount + 1);
    const joist = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, d - 0.4), joistMat);
    joist.position.set(jx, -0.14, 0);
    roofGroup.add(joist);
  }

  const roofTex = createCorrugatedRoofTexture().clone();
  roofTex.repeat.set(Math.max(1, w / 2.6), Math.max(1, d / 2.6));
  roofTex.needsUpdate = true;

  if (roofStyle === 'pitched') {
    const shingleMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x67788f,
        roughness: 0.80,
        metalness: 0.15,
      })
    );
    const gableTex = createClapboardSidingTexture().clone();
    gableTex.repeat.set(Math.max(1, Math.min(w, d) / 2.8), 1);
    gableTex.needsUpdate = true;
    const gableMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: gableTex,
        color: 0x91a6bd,
        roughness: 0.82,
      })
    );
    const trimMat = registerRoofMat(makeStdMat(0x46566b, 0.78, 0.12));

    const ridgeAlongX = w >= d;
    const span = ridgeAlongX ? d : w;
    const length = ridgeAlongX ? w : d;
    const pitchH = Math.min(2.1, Math.max(1.1, span * 0.24));
    const overhang = 0.45;
    const halfSpan = span * 0.5 + overhang;
    const slopeLen = Math.hypot(halfSpan, pitchH);
    const slopeAngle = Math.atan2(pitchH, halfSpan);

    const roofRig = new THREE.Group();
    if (!ridgeAlongX) roofRig.rotation.y = Math.PI / 2;
    roofGroup.add(roofRig);

    const slopeGeo = new THREE.BoxGeometry(length + overhang * 2, 0.14, slopeLen);
    const slopePos = new THREE.Mesh(slopeGeo, shingleMat);
    slopePos.position.set(0, pitchH * 0.5, halfSpan * 0.5);
    slopePos.rotation.x = slopeAngle;

    const slopeNeg = new THREE.Mesh(slopeGeo, shingleMat);
    slopeNeg.position.set(0, pitchH * 0.5, -halfSpan * 0.5);
    slopeNeg.rotation.x = -slopeAngle;

    const ridgeCap = new THREE.Mesh(
      new THREE.BoxGeometry(length + overhang * 2 + 0.08, 0.16, 0.24),
      trimMat
    );
    ridgeCap.position.y = pitchH + 0.04;

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-span * 0.5, 0);
    gableShape.lineTo(span * 0.5, 0);
    gableShape.lineTo(0, pitchH);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.16, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);

    const gableL = new THREE.Mesh(gableGeo, gableMat);
    gableL.position.set(-length * 0.5, 0, 0);
    const gableR = new THREE.Mesh(gableGeo, gableMat);
    gableR.position.set(length * 0.5 - 0.16, 0, 0);

    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, pitchH * 0.85, 0.62),
      registerRoofMat(makeStdMat(0x7c574d, 0.86, 0.05))
    );
    chimney.position.set(length * 0.24, pitchH * 0.85, -span * 0.18);

    roofRig.add(slopePos, slopeNeg, ridgeCap, gableL, gableR, chimney);
  } else {
    // Walkable flat industrial rooftop deck + low safety parapet + tucked HVAC & vent
    const metalRoofMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: roofTex,
        color: 0x73869c,
        roughness: 0.68,
        metalness: 0.32,
      })
    );
    const parapetMat = registerRoofMat(
      new THREE.MeshStandardMaterial({
        map: createConcreteTexture(),
        normalMap: createConcreteNormalMap(),
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x7b8ca0,
        roughness: 0.84,
      })
    );
    const propMat = registerRoofMat(makeStdMat(0x46586e, 0.58, 0.42));

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.24), metalRoofMat);
    deck.position.y = 0.09;
    roofGroup.add(deck);

    const pH = def.rooftopWalkable ? 0.28 : 0.36;
    const pF = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, pH, 0.18), parapetMat);
    pF.position.set(0, pH * 0.5 + 0.06, d * 0.5 + 0.06);
    const pB = pF.clone();
    pB.position.z = -d * 0.5 - 0.06;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.18, pH, d + 0.32), parapetMat);
    pL.position.set(-w * 0.5 - 0.06, pH * 0.5 + 0.06, 0);
    const pR = pL.clone();
    pR.position.x = w * 0.5 + 0.06;
    roofGroup.add(pF, pB, pL, pR);

    // Keep rooftop props tucked near corners so walkable roofs have clear sniper/stealth lanes
    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(1.4, w * 0.22), 0.58, Math.min(1.1, d * 0.2)),
      propMat
    );
    hvac.position.set(w * 0.32, 0.45, -d * 0.28);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.68, 8), propMat);
    pipe.position.set(-w * 0.34, 0.50, -d * 0.28);

    roofGroup.add(hvac, pipe);
  }

  enableShadows(roofGroup, true, true);

  let currentOpacity = 1;

  return {
    id: def.id,
    group,
    setRoofOpacity(opacity: number) {
      const clamped = THREE.MathUtils.clamp(opacity, 0, 1);
      if (Math.abs(clamped - currentOpacity) < 0.005) return;
      currentOpacity = clamped;
      roofGroup.visible = clamped > 0.02;
      const writeDepth = clamped > 0.92;
      for (let i = 0; i < roofMaterials.length; i++) {
        const m = roofMaterials[i];
        m.opacity = clamped;
        m.depthWrite = writeDepth;
      }
      interiorLight.intensity = 5.8 + (1 - clamped) * 3.4;
    },
  };
}

