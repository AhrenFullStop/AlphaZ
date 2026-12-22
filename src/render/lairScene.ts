import * as THREE from 'three';
import type { HordeCounts, WeaponId, ZombieClass } from '../types';
import { createAlphaZMesh, createZombieMesh, type AnimatedRig } from './models';
import { createConcreteTexture, createWetAsphaltTextures, createWoodPlankTexture } from './textures';

export type LairCameraView = 'main_menu' | 'war_table' | 'mutagen_bench' | 'roster';

interface CameraPreset {
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
}

const CAMERA_PRESETS: Record<LairCameraView, CameraPreset> = {
  main_menu: {
    pos: new THREE.Vector3(-4.2, 6.4, 10.6),
    lookAt: new THREE.Vector3(0.1, 1.5, -0.3),
  },
  war_table: {
    pos: new THREE.Vector3(-2.6, 4.1, 4.4),
    lookAt: new THREE.Vector3(-2.1, 1.15, 0.7),
  },
  mutagen_bench: {
    pos: new THREE.Vector3(0.4, 2.75, 4.2),
    lookAt: new THREE.Vector3(3.8, 1.45, 0.4),
  },
  roster: {
    pos: new THREE.Vector3(-0.2, 3.2, 6.8),
    lookAt: new THREE.Vector3(0.3, 1.35, -2.0),
  },
};

interface LoiterSlot {
  x: number;
  z: number;
  rotY: number;
  preferred?: ZombieClass;
}

const LOITER_SLOTS: LoiterSlot[] = [
  { x: 1.55, z: -1.65, rotY: 0.25, preferred: 'shambler' }, // standing awkwardly in moonlight spill
  { x: -1.35, z: -3.25, rotY: 0.42, preferred: 'shambler' }, // slumped near shelves & tires
  { x: -0.25, z: -3.1, rotY: -0.2, preferred: 'runner' }, // crouched/hunched by tires
  { x: 2.85, z: -2.55, rotY: -0.65, preferred: 'brute' }, // hulking in back-right corner
  { x: 2.3, z: 1.85, rotY: -1.1, preferred: 'crawler' }, // legless crawler near workbench
  { x: -3.9, z: -2.4, rotY: 0.85, preferred: 'screamer' }, // gaunt screamer by back-left rack
  { x: 0.55, z: -2.6, rotY: 0.15 },
  { x: -2.6, z: -2.8, rotY: 0.55 },
  { x: 2.4, z: -0.5, rotY: -0.8 },
  { x: -0.4, z: 2.5, rotY: 2.6 },
];

function createWarMapTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Aged folded paper map base
    ctx.fillStyle = '#d9cfb8';
    ctx.fillRect(0, 0, 512, 384);

    // Subtle topographic suburban blocks
    ctx.fillStyle = 'rgba(138, 148, 128, 0.35)';
    ctx.fillRect(42, 46, 128, 92);
    ctx.fillRect(212, 54, 162, 108);
    ctx.fillRect(396, 62, 78, 128);
    ctx.fillRect(68, 184, 145, 134);
    ctx.fillRect(256, 206, 174, 118);

    // Road grid
    ctx.strokeStyle = '#736a58';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 165);
    ctx.lineTo(512, 172);
    ctx.moveTo(192, 0);
    ctx.lineTo(198, 384);
    ctx.moveTo(382, 0);
    ctx.lineTo(374, 384);
    ctx.stroke();

    // Fine crease lines
    ctx.strokeStyle = 'rgba(65, 55, 42, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 384);
    ctx.moveTo(0, 192);
    ctx.lineTo(512, 192);
    ctx.stroke();

    // Tactical hand-drawn circles around strongholds
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 4;
    for (const [cx, cy, r] of [
      [118, 98, 28],
      [295, 114, 34],
      [148, 254, 30],
      [348, 268, 32],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHAFT_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uTime;
  void main() {
    float across = sin(vUv.x * 3.14159265);
    float along = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.45);
    float streak = 0.85 + 0.15 * sin(vUv.x * 16.0 + uTime * 0.6);
    float alpha = across * along * streak * 0.22;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * Live 3D Cutaway Garage Diorama for the Main Menu & Lair Hub
 * (faithfully matching assets/concept/04_lair_hub_diorama.jpg).
 */
export class LairDioramaScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dioramaRoot = new THREE.Group();
  private readonly rosterGroup = new THREE.Group();

  private currentView: LairCameraView = 'main_menu';
  private readonly camPos = CAMERA_PRESETS.main_menu.pos.clone();
  private readonly camLookAt = CAMERA_PRESETS.main_menu.lookAt.clone();

  private readonly hangingLampPivot = new THREE.Group();
  private readonly lampLight: THREE.SpotLight;
  private readonly mutagenLight: THREE.PointLight;
  private readonly moonlightSpot: THREE.SpotLight;
  private readonly shaftMat: THREE.ShaderMaterial;
  private readonly jarCoreMats: THREE.MeshStandardMaterial[] = [];

  private benchPistol!: THREE.Group;
  private benchShotgun!: THREE.Group;

  private readonly dustPoints: THREE.Points;
  private readonly dustBaseY: Float32Array;

  private readonly alphaRig: AnimatedRig;
  private readonly hordeRigs: Array<{ rig: AnimatedRig; phase: number; zClass: ZombieClass }> = [];

  private elapsed = 0;
  private lastRosterKey = '';
  private readonly ownedTextures: THREE.Texture[] = [];

  constructor() {
    this.scene.background = new THREE.Color(0x0a101d);
    this.scene.fog = new THREE.FogExp2(0x0a101d, 0.032);

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.2, 60);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);

    this.scene.add(this.dioramaRoot);
    this.dioramaRoot.add(this.rosterGroup);

    // Ambient cool nocturnal fill so shadows stay painterly
    const hemi = new THREE.HemisphereLight(0x3a5485, 0x101520, 0.78);
    this.scene.add(hemi);

    // Warm amber hanging work-lamp lighting over War Table
    this.lampLight = new THREE.SpotLight(0xffb44c, 16, 13, Math.PI * 0.42, 0.65, 1.35);
    this.lampLight.castShadow = true;
    this.lampLight.shadow.mapSize.set(1024, 1024);
    this.lampLight.shadow.bias = -0.001;

    // Cool blue moonlight pouring under the half-open roll-up garage door
    this.moonlightSpot = new THREE.SpotLight(0x7dd3fc, 15, 16, Math.PI * 0.34, 0.6, 1.2);
    this.moonlightSpot.position.set(1.6, 2.3, -5.8);
    this.moonlightSpot.target.position.set(1.1, 0, 1.4);
    this.moonlightSpot.castShadow = true;
    this.moonlightSpot.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.moonlightSpot, this.moonlightSpot.target);

    // Emerald glow from Mutagen Workbench jars
    this.mutagenLight = new THREE.PointLight(0x4ade80, 5.5, 6.8, 1.5);
    this.mutagenLight.position.set(3.8, 1.7, 0.3);
    this.scene.add(this.mutagenLight);

    // Volumetric moonlight shaft shader material
    this.shaftMat = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERT,
      fragmentShader: SHAFT_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0x7dd3fc) },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.buildGarageStructure();
    this.buildWarTable();
    this.buildMutagenWorkbench();
    this.buildGarageProps();

    // Floating dust motes catching warm lamp & cool moonlight
    const dustCount = 70;
    const dustPos = new Float32Array(dustCount * 3);
    this.dustBaseY = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 9.5;
      const y = 0.5 + Math.random() * 3.6;
      dustPos[i * 3 + 1] = y;
      this.dustBaseY[i] = y;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 7.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.055,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dioramaRoot.add(this.dustPoints);

    // Alpha Z standing thoughtfully beside the War Table
    this.alphaRig = createAlphaZMesh();
    this.alphaRig.group.position.set(-3.35, 0, 1.6);
    this.alphaRig.group.rotation.y = 1.05;
    this.dioramaRoot.add(this.alphaRig.group);

    // Default preview roster until syncRoster is called
    this.syncRoster({ shambler: 3, runner: 1, brute: 0, crawler: 0, screamer: 0 }, []);
  }

  private buildGarageStructure(): void {
    const wet = createWetAsphaltTextures();
    const concrete = createConcreteTexture();
    const wood = createWoodPlankTexture();

    const floorMap = wet.map.clone();
    floorMap.repeat.set(2.2, 1.8);
    floorMap.needsUpdate = true;
    const floorRough = wet.roughnessMap.clone();
    floorRough.repeat.set(2.2, 1.8);
    floorRough.needsUpdate = true;
    const floorBump = wet.bumpMap.clone();
    floorBump.repeat.set(2.2, 1.8);
    floorBump.needsUpdate = true;
    this.ownedTextures.push(floorMap, floorRough, floorBump);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      roughnessMap: floorRough,
      bumpMap: floorBump,
      bumpScale: 0.03,
      color: 0x7b8594,
      roughness: 0.95,
      metalness: 0.1,
    });

    const slabSideMat = new THREE.MeshStandardMaterial({
      map: concrete,
      color: 0x3b4454,
      roughness: 0.9,
    });

    // Cutaway garage floor slab
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.55, 8.6),
      [slabSideMat, slabSideMat, floorMat, slabSideMat, slabSideMat, slabSideMat]
    );
    slab.position.set(0, -0.275, 0);
    slab.receiveShadow = true;
    this.dioramaRoot.add(slab);

    const wallMat = new THREE.MeshStandardMaterial({
      map: concrete,
      color: 0x5c636e,
      roughness: 0.88,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      map: wood,
      color: 0x755438,
      roughness: 0.86,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x2b3442,
      roughness: 0.55,
      metalness: 0.58,
    });

    // Left cutaway wall
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.85, 8.4), wallMat);
    leftWall.position.set(-5.15, 1.925, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    this.dioramaRoot.add(leftWall);

    // Back wall left segment (beside roll-up door)
    const backLeft = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.85, 0.34), wallMat);
    backLeft.position.set(-2.6, 1.925, -4.15);
    backLeft.castShadow = true;
    backLeft.receiveShadow = true;
    this.dioramaRoot.add(backLeft);

    // Back wall header above roll-up door + right pillar
    const backHeader = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.72, 0.34), wallMat);
    backHeader.position.set(1.8, 3.5, -4.15);
    const backRightPillar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.85, 0.34), wallMat);
    backRightPillar.position.set(4.45, 1.925, -4.15);
    this.dioramaRoot.add(backHeader, backRightPillar);

    // Right cutaway wall (behind Mutagen Workbench)
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.4, 7.2), wallMat);
    rightWall.position.set(5.15, 1.7, -0.5);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    this.dioramaRoot.add(rightWall);

    // Half-open corrugated roll-up garage door (x: 0.0 -> 3.6)
    const doorGroup = new THREE.Group();
    doorGroup.position.set(1.8, 2.38, -4.08);
    const slatMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.58,
      metalness: 0.52,
    });
    for (let i = 0; i < 6; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.22, 0.08), slatMat);
      slat.position.y = (i - 2.5) * 0.25;
      slat.castShadow = true;
      doorGroup.add(slat);
    }
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.55, 12), darkMetal);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, 0.92, 0.14);
    doorGroup.add(drum);
    this.dioramaRoot.add(doorGroup);

    // Moonlit exterior backdrop visible under the half-open roll-up door
    const outsideGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 1.9),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32 })
    );
    outsideGlow.position.set(1.8, 0.92, -4.55);
    this.dioramaRoot.add(outsideGlow);

    // Angled volumetric cool-blue moonlight shafts spilling onto the wet garage floor
    for (const cfg of [
      { x: 1.35, rotZ: -0.06, w: 2.8 },
      { x: 2.15, rotZ: 0.05, w: 2.4 },
    ]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w, 5.8), this.shaftMat);
      shaft.position.set(cfg.x, 1.08, -1.65);
      shaft.rotation.x = -Math.PI * 0.37;
      shaft.rotation.z = cfg.rotZ;
      this.dioramaRoot.add(shaft);
    }

    // Exposed heavy timber roof trusses & rafters spanning overhead
    for (const tx of [-4.6, -2.2, 0.2, 2.6]) {
      const truss = new THREE.Group();
      truss.position.set(tx, 3.85, 0);

      const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 8.5), timberMat);
      tieBeam.castShadow = true;
      truss.add(tieBeam);

      const rafterF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 4.6), timberMat);
      rafterF.position.set(0, 0.65, 2.05);
      rafterF.rotation.x = 0.29;
      const rafterB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 4.6), timberMat);
      rafterB.position.set(0, 0.65, -2.05);
      rafterB.rotation.x = -0.29;
      const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.14), timberMat);
      kingPost.position.set(0, 0.64, 0);
      truss.add(rafterF, rafterB, kingPost);

      this.dioramaRoot.add(truss);
    }

    // Ridge beam & partial cutaway shingles on back roof slope
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.2, 0.2), timberMat);
    ridge.position.set(-0.6, 5.1, 0);
    const roofDeck = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.14, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.85, metalness: 0.12 })
    );
    roofDeck.position.set(-0.6, 4.55, -2.1);
    roofDeck.rotation.x = -0.29;
    this.dioramaRoot.add(ridge, roofDeck);

    // Front-left timber support post
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.9, 0.22), timberMat);
    frontPost.position.set(-4.6, 1.95, 3.6);
    frontPost.castShadow = true;
    this.dioramaRoot.add(frontPost);
  }

  private buildWarTable(): void {
    const wood = createWoodPlankTexture();
    const tableWood = new THREE.MeshStandardMaterial({
      map: wood,
      color: 0x85603e,
      roughness: 0.82,
    });

    const tableGroup = new THREE.Group();
    tableGroup.position.set(-2.1, 0, 0.85);
    tableGroup.rotation.y = 0.12;
    this.dioramaRoot.add(tableGroup);

    // Heavy wooden tabletop & 4 sturdy legs
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 1.7), tableWood);
    top.position.y = 0.96;
    top.castShadow = true;
    top.receiveShadow = true;
    tableGroup.add(top);

    const legGeo = new THREE.BoxGeometry(0.14, 0.94, 0.14);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, tableWood);
        leg.position.set(sx * 1.18, 0.47, sz * 0.68);
        leg.castShadow = true;
        tableGroup.add(leg);
      }
    }

    // Tactical suburban map sheet spread across table
    const mapTex = createWarMapTexture();
    this.ownedTextures.push(mapTex);
    const mapMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 1.32),
      new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.78 })
    );
    mapMesh.rotation.x = -Math.PI / 2;
    mapMesh.position.set(0, 1.028, 0);
    mapMesh.receiveShadow = true;
    tableGroup.add(mapMesh);

    // Glowing tactical map pins & red intel yarn connecting strongholds
    const pinPositions: Array<{ p: THREE.Vector3; col: number }> = [
      { p: new THREE.Vector3(-0.62, 1.07, -0.30), col: 0x4ade80 },
      { p: new THREE.Vector3(0.12, 1.07, -0.22), col: 0xf97316 },
      { p: new THREE.Vector3(-0.34, 1.07, 0.32), col: 0x38bdf8 },
      { p: new THREE.Vector3(0.56, 1.07, 0.28), col: 0xef4444 },
      { p: new THREE.Vector3(0.46, 1.07, -0.34), col: 0xc084fc },
    ];

    const pinGeo = new THREE.SphereGeometry(0.042, 8, 8);
    const stemGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7 });

    for (const pin of pinPositions) {
      const head = new THREE.Mesh(
        pinGeo,
        new THREE.MeshStandardMaterial({
          color: pin.col,
          emissive: pin.col,
          emissiveIntensity: 1.9,
          roughness: 0.2,
        })
      );
      head.position.copy(pin.p);
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(pin.p.x, pin.p.y - 0.03, pin.p.z);
      tableGroup.add(head, stem);
    }

    // Red string lines connecting pins
    const stringPts = [
      pinPositions[0].p, pinPositions[1].p,
      pinPositions[1].p, pinPositions[3].p,
      pinPositions[0].p, pinPositions[2].p,
      pinPositions[2].p, pinPositions[3].p,
      pinPositions[1].p, pinPositions[4].p,
    ];
    const strGeo = new THREE.BufferGeometry().setFromPoints(stringPts);
    const strLine = new THREE.LineSegments(
      strGeo,
      new THREE.LineBasicMaterial({ color: 0xef4444 })
    );
    tableGroup.add(strLine);

    // Wooden chair tucked on front side of table
    const chair = new THREE.Group();
    chair.position.set(-0.78, 0, 1.02);
    chair.rotation.y = 0.25;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.54), tableWood);
    seat.position.y = 0.52;
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.07), tableWood);
    backrest.position.set(0, 0.86, 0.24);
    chair.add(seat, backrest);
    const cLegGeo = new THREE.BoxGeometry(0.06, 0.52, 0.06);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cl = new THREE.Mesh(cLegGeo, tableWood);
        cl.position.set(sx * 0.22, 0.26, sz * 0.22);
        chair.add(cl);
      }
    }
    tableGroup.add(chair);

    // Hanging warm amber caged work-lamp directly above the War Table
    this.hangingLampPivot.position.set(-2.1, 3.85, 0.85);
    this.dioramaRoot.add(this.hangingLampPivot);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 1.25, 6),
      new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.8 })
    );
    cord.position.y = -0.625;
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.24, 12, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x2d3748,
        roughness: 0.45,
        metalness: 0.65,
        side: THREE.DoubleSide,
      })
    );
    shade.position.y = -1.26;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 3.8,
        roughness: 0.1,
      })
    );
    bulb.position.y = -1.36;

    this.lampLight.position.set(0, -1.38, 0);
    this.lampLight.target.position.set(0, -3.85, 0);
    this.hangingLampPivot.add(cord, shade, bulb, this.lampLight, this.lampLight.target);
  }

  private buildMutagenWorkbench(): void {
    const wood = createWoodPlankTexture();
    const benchMat = new THREE.MeshStandardMaterial({
      map: wood,
      color: 0x624d3b,
      roughness: 0.82,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x2a3442,
      roughness: 0.48,
      metalness: 0.65,
    });

    const benchGroup = new THREE.Group();
    benchGroup.position.set(4.32, 0, 0.3);
    this.dioramaRoot.add(benchGroup);

    // Workbench top, lower shelf, and steel legs
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 3.3), benchMat);
    top.position.y = 0.96;
    top.castShadow = true;
    top.receiveShadow = true;
    const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.07, 3.1), benchMat);
    lowerShelf.position.y = 0.28;
    benchGroup.add(top, lowerShelf);

    const legGeo = new THREE.BoxGeometry(0.1, 0.94, 0.1);
    for (const sx of [-0.5, 0.5]) {
      for (const sz of [-1.52, 1.52]) {
        const l = new THREE.Mesh(legGeo, metalMat);
        l.position.set(sx, 0.47, sz);
        benchGroup.add(l);
      }
    }

    // Wall-mounted upper mutagen jar shelf & pegboard
    const pegboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.15, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.85 })
    );
    pegboard.position.set(0.62, 1.65, 0);
    const upperShelf = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 2.5), benchMat);
    upperShelf.position.set(0.42, 2.38, 0);
    benchGroup.add(pegboard, upperShelf);

    // Glowing emerald glass mutagen jars (#4ade80) on workbench & upper shelf
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x86efac,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
      metalness: 0.1,
    });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });

    const addMutagenJar = (x: number, y: number, z: number, r: number, h: number) => {
      const jar = new THREE.Group();
      jar.position.set(x, y, z);

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x22c55e,
        emissiveIntensity: 2.5,
        roughness: 0.2,
      });
      this.jarCoreMats.push(coreMat);

      const liquid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.78, h * 0.72, 10), coreMat);
      liquid.position.y = h * 0.38;
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), glassMat);
      glass.position.y = h * 0.5;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.06, 10), lidMat);
      lid.position.y = h + 0.02;

      jar.add(liquid, glass, lid);
      benchGroup.add(jar);
    };

    // Bench jars
    addMutagenJar(-0.1, 1.01, -0.95, 0.15, 0.36);
    addMutagenJar(-0.22, 1.01, -0.56, 0.10, 0.25);
    addMutagenJar(0.18, 1.01, -0.78, 0.09, 0.22);
    // Upper shelf jars
    addMutagenJar(0.36, 2.42, -0.78, 0.13, 0.34);
    addMutagenJar(0.38, 2.42, -0.35, 0.10, 0.26);

    // Salvaged Firearms displayed on the Mutagen Workbench when unlocked!
    const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.35, metalness: 0.78 });
    const stockWood = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.75 });

    // Suppressed Pistol lying flat on bench
    this.benchPistol = new THREE.Group();
    this.benchPistol.position.set(-0.08, 1.05, 0.28);
    this.benchPistol.rotation.y = 0.24;
    const pBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.28), gunMetal);
    const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.08), metalMat);
    pGrip.position.set(-0.08, 0, -0.1);
    const pSupp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8), gunMetal);
    pSupp.rotation.x = Math.PI / 2;
    pSupp.position.set(0, 0, 0.26);
    this.benchPistol.add(pBody, pGrip, pSupp);
    this.benchPistol.visible = false;
    benchGroup.add(this.benchPistol);

    // Scavenged Trench Shotgun resting alongside on bench
    this.benchShotgun = new THREE.Group();
    this.benchShotgun.position.set(0.12, 1.05, 0.98);
    this.benchShotgun.rotation.y = -0.14;
    const sStock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.34), stockWood);
    sStock.position.z = -0.34;
    const sRec = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.28), gunMetal);
    const sBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.62, 8), gunMetal);
    sBar.rotation.x = Math.PI / 2;
    sBar.position.z = 0.42;
    const sPump = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 0.22), stockWood);
    sPump.position.set(0, -0.02, 0.38);
    this.benchShotgun.add(sStock, sRec, sBar, sPump);
    this.benchShotgun.visible = false;
    benchGroup.add(this.benchShotgun);
  }

  private buildGarageProps(): void {
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x3b4554, roughness: 0.6, metalness: 0.55 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.9, metalness: 0.05 });
    const redPropMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.25 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x7c6244, roughness: 0.88 });

    // Back-left metal storage rack with supply crates
    const rack = new THREE.Group();
    rack.position.set(-2.3, 0, -3.55);
    for (const sy of [0.55, 1.35, 2.15]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.68), rackMat);
      shelf.position.y = sy;
      rack.add(shelf);
    }
    const postGeo = new THREE.BoxGeometry(0.06, 2.35, 0.06);
    for (const sx of [-0.88, 0.88]) {
      for (const sz of [-0.3, 0.3]) {
        const p = new THREE.Mesh(postGeo, rackMat);
        p.position.set(sx, 1.18, sz);
        rack.add(p);
      }
    }
    const cardboard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.48), boxMat);
    cardboard.position.set(0.3, 2.4, 0);
    rack.add(cardboard);
    this.dioramaRoot.add(rack);

    // Stacked rubber tires near back-center (matching 04_lair_hub_diorama.jpg)
    const tireGeo = new THREE.TorusGeometry(0.36, 0.14, 10, 18);
    for (let i = 0; i < 3; i++) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(-0.65, 0.14 + i * 0.26, -3.28);
      tire.castShadow = true;
      this.dioramaRoot.add(tire);
    }
    const leaningTire = new THREE.Mesh(tireGeo, tireMat);
    leaningTire.position.set(-0.02, 0.42, -3.45);
    leaningTire.rotation.y = 0.45;
    leaningTire.rotation.x = -0.22;
    this.dioramaRoot.add(leaningTire);

    // Red gas can by the Mutagen Bench & battery charger by left wall
    const gasCan = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 0.2), redPropMat);
    gasCan.position.set(3.45, 0.22, -1.65);
    const charger = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.82, 0.44), redPropMat);
    charger.position.set(-4.55, 0.41, -0.6);
    this.dioramaRoot.add(gasCan, charger);

    // Left wall tool pegboard
    const toolBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.05, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.85 })
    );
    toolBoard.position.set(-4.95, 1.9, -1.6);
    this.dioramaRoot.add(toolBoard);
  }

  public setView(view: LairCameraView): void {
    this.currentView = view;
  }

  /**
   * Synchronizes the live loitering zombies inside the garage with SaveState.roster
   * and reveals unlocked salvaged firearms on the right-side Mutagen Workbench.
   */
  public syncRoster(roster: HordeCounts, unlockedWeapons: WeaponId[]): void {
    this.benchPistol.visible = unlockedWeapons.includes('pistol');
    this.benchShotgun.visible = unlockedWeapons.includes('shotgun');

    // Also let Alpha Z show highest unlocked sidearm optionally or keep hands relaxed
    const key = `${roster.shambler}|${roster.runner}|${roster.brute}|${roster.crawler}|${roster.screamer}`;
    if (key === this.lastRosterKey) return;
    this.lastRosterKey = key;

    // Clear existing loiter rigs
    while (this.rosterGroup.children.length > 0) {
      this.rosterGroup.remove(this.rosterGroup.children[0]);
    }
    this.hordeRigs.length = 0;

    // Build representative list of up to LOITER_SLOTS.length zombies, prioritizing 1 of each owned class first
    const classes: ZombieClass[] = ['brute', 'crawler', 'screamer', 'runner', 'shambler'];
    const remaining: HordeCounts = { ...roster };
    const spawnList: ZombieClass[] = [];

    // Pass 1: guarantee at least one visual model of every owned class
    for (const c of classes) {
      if (remaining[c] > 0 && spawnList.length < LOITER_SLOTS.length) {
        spawnList.push(c);
        remaining[c]--;
      }
    }
    // Pass 2: fill remaining loiter slots proportionally
    let added = true;
    while (added && spawnList.length < LOITER_SLOTS.length) {
      added = false;
      for (const c of classes) {
        if (remaining[c] > 0 && spawnList.length < LOITER_SLOTS.length) {
          spawnList.push(c);
          remaining[c]--;
          added = true;
        }
      }
    }

    const usedSlotIndices = new Set<number>();

    for (let i = 0; i < spawnList.length; i++) {
      const zClass = spawnList[i];
      // Prefer class-matched corner slot if still free
      let slotIdx = LOITER_SLOTS.findIndex((s, idx) => !usedSlotIndices.has(idx) && s.preferred === zClass);
      if (slotIdx === -1) {
        slotIdx = LOITER_SLOTS.findIndex((_, idx) => !usedSlotIndices.has(idx));
      }
      if (slotIdx === -1) break;
      usedSlotIndices.add(slotIdx);

      const slot = LOITER_SLOTS[slotIdx];
      const rig = createZombieMesh(zClass);
      rig.group.position.set(slot.x, 0, slot.z);
      rig.group.rotation.y = slot.rotY;
      this.rosterGroup.add(rig.group);
      this.hordeRigs.push({ rig, phase: i * 1.37, zClass });
    }
  }

  public update(dt: number): void {
    const step = Math.min(dt, 0.1);
    this.elapsed += step;

    // Smooth camera pan/dolly between main_menu, war_table, mutagen_bench, and roster views
    const preset = CAMERA_PRESETS[this.currentView];
    const lerpFactor = Math.min(1, step * 4.5);
    const swayX = Math.sin(this.elapsed * 0.42) * 0.18;
    const swayY = Math.cos(this.elapsed * 0.31) * 0.08;

    const targetPos = preset.pos.clone().add(new THREE.Vector3(swayX, swayY, 0));
    this.camPos.lerp(targetPos, lerpFactor);
    this.camLookAt.lerp(preset.lookAt, lerpFactor);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);

    // Subtle pendulum sway on the warm hanging amber work-lamp
    this.hangingLampPivot.rotation.z = Math.sin(this.elapsed * 0.95) * 0.032;
    this.hangingLampPivot.rotation.x = Math.cos(this.elapsed * 0.72) * 0.018;
    this.lampLight.intensity = 15.5 + Math.sin(this.elapsed * 7.3) * 0.45;

    // Pulsing emerald mutagen jar glow
    const jarPulse = 2.25 + Math.sin(this.elapsed * 2.2) * 0.45;
    for (let i = 0; i < this.jarCoreMats.length; i++) {
      this.jarCoreMats[i].emissiveIntensity = jarPulse + (i % 2) * 0.25;
    }
    this.mutagenLight.intensity = 5.0 + Math.sin(this.elapsed * 2.2) * 0.7;

    // Moonlight shaft shimmer
    this.shaftMat.uniforms.uTime.value = this.elapsed;

    // Floating dust motes
    const dustAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = dustAttr.array as Float32Array;
    for (let i = 0; i < this.dustBaseY.length; i++) {
      arr[i * 3 + 1] = this.dustBaseY[i] + Math.sin(this.elapsed * 0.7 + i * 1.1) * 0.16;
    }
    dustAttr.needsUpdate = true;

    // Animate Alpha Z and loitering horde zombies
    this.alphaRig.update(step, 0, 'idle', this.elapsed);
    for (let i = 0; i < this.hordeRigs.length; i++) {
      const h = this.hordeRigs[i];
      h.rig.update(step, 0, 'idle', this.elapsed + h.phase);
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  public resize(w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  public dispose(): void {
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.length = 0;

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else if (obj.material) {
          obj.material.dispose();
        }
      }
    });
  }
}
