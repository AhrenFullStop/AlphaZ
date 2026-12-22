import * as THREE from 'three';
import { sound } from '../render/audio';
import { createAlphaZMesh, createHumanMesh, createZombieMesh, type AnimatedRig } from '../render/models';
import { DynamicLightingRig } from '../render/lighting';
import type {
  GraphicsQuality,
  InputState,
  InteractKind,
  MissionHUDState,
  SaveState,
  StoryBeat,
  Vec2,
  ZombieClass,
} from '../types';
import { WORLD_LANDMARKS, type WorldLandmark } from '../ui/OpenWorldUI';
import { CameraRig } from './CameraRig';

export interface OpenWorldCallbacks {
  onHUDUpdate: (hud: MissionHUDState) => void;
  onOpenValleyMap: (playerPos: Vec2) => void;
  onOpenPen: (zClass: ZombieClass) => void;
  onOpenShop: () => void;
  onEnterOutpost: (levelId: string) => void;
  onTalkNpc: (beats: StoryBeat[]) => void;
  onLootDiscovery: (supplies: number, c4: number, message: string) => void;
}

interface WorldInteractable {
  id: string;
  label: string;
  kind: Exclude<InteractKind, null>;
  pos: THREE.Vector3;
  radius: number;
  onInteract: () => void;
  mesh?: THREE.Object3D;
  used?: boolean;
}

interface PenVisual {
  zClass: ZombieClass;
  center: THREE.Vector3;
  rigs: { rig: AnimatedRig; angle: number; speed: number; radius: number }[];
}

interface PatrolGuard {
  rig: AnimatedRig;
  pos: THREE.Vector3;
  waypoints: Vec2[];
  wpIndex: number;
  alive: boolean;
}

const TOWN_LOCAL_DIALOGUES: StoryBeat[][] = [
  [
    {
      id: 'town_local_1',
      speaker: 'Toby the Bridge Keeper',
      roleTag: 'HAVEN CREEK • LOCAL',
      portrait: 'radio',
      text: "Hey Cole. Folks here don't mind the green eyes—at least you don't tax our firewood like Captain Vance does.",
    },
  ],
  [
    {
      id: 'town_local_2',
      speaker: 'Nurse Priya',
      roleTag: 'HAVEN CREEK • CLINIC',
      portrait: 'elena',
      text: "Your wife Dr. Mercer left a trauma kit with us before Major Kess pulled her north. Check the crashed evac bird east of town.",
    },
  ],
  [
    {
      id: 'town_local_3',
      speaker: 'Old Man Harlan',
      roleTag: 'HAVEN CREEK • SCOUT',
      portrait: 'radio',
      text: "Saw Vance's boys lock a suppressed pistol in the Outpost Zero armory. Sneak past the campfire and it's yours.",
    },
  ],
];

export class OpenWorldSession {
  private readonly scene = new THREE.Scene();
  private readonly cameraRig: CameraRig;
  private readonly lighting: DynamicLightingRig;
  private readonly callbacks: OpenWorldCallbacks;

  private save: SaveState;
  private readonly alphaRig: AnimatedRig;
  private readonly alphaPos = new THREE.Vector3(-58, 0, 62);
  private alphaVelY = 0;
  private alphaFacingYaw = Math.PI;
  private crouchToggle = false;
  private diveTimer = 0;
  private diveDirX = 0;
  private diveDirZ = 1;
  private animTime = 0;
  private hudTimer = 0;
  private activeBarkText = '';
  private activeBarkTimer = 0;

  private readonly interactables: WorldInteractable[] = [];
  private readonly pens: PenVisual[] = [];
  private readonly townNpcs: { rig: AnimatedRig; pos: THREE.Vector3; yaw: number }[] = [];
  private readonly patrols: PatrolGuard[] = [];
  private readonly outpostBeacons = new Map<string, THREE.Mesh>();

  constructor(save: SaveState, callbacks: OpenWorldCallbacks, spawnPos?: Vec2) {
    this.save = save;
    this.callbacks = callbacks;

    this.cameraRig = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight), 220, 220);
    this.lighting = new DynamicLightingRig(this.scene, save.settings.quality);

    if (spawnPos) {
      this.alphaPos.set(spawnPos.x, 0, spawnPos.z);
    }

    this.alphaRig = createAlphaZMesh();
    this.alphaRig.group.position.copy(this.alphaPos);
    this.alphaRig.setWeapon?.(save.equippedWeapon);
    this.scene.add(this.alphaRig.group);

    this.buildValleyTerrain();
    this.buildWalkableBase();
    this.buildHavenCreekTown();
    this.buildOutpostLandmarks();
    this.buildDiscoveriesAndPatrols();

    this.cameraRig.snapToPlayer(this.alphaPos, this.alphaFacingYaw);
    this.emitHUD();
  }

  public syncSave(save: SaveState): void {
    this.save = save;
    this.alphaRig.setWeapon?.(save.equippedWeapon);
    this.rebuildPenZombies();
    this.updateOutpostBeaconColors();
    this.emitHUD();
  }

  public teleportTo(pos: Vec2, label?: string): void {
    this.alphaPos.set(pos.x, 0, pos.z + 4);
    this.alphaVelY = 0;
    this.cameraRig.snapToPlayer(this.alphaPos, Math.PI);
    if (label) {
      this.showToast(`FAST TRAVELED TO ${label}`);
    }
    sound.playScan();
    this.emitHUD();
  }

  public getPlayerPos(): Vec2 {
    return { x: this.alphaPos.x, z: this.alphaPos.z };
  }

  public resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
  }

  public setQuality(_quality: GraphicsQuality): void {
    // Handled via renderer pixel ratio & shadows in main.ts
  }

  public toggleCrouch(): void {
    if (this.diveTimer > 0) return;
    this.crouchToggle = !this.crouchToggle;
    sound.playClick();
    this.emitHUD();
  }

  public actionJump(): void {
    if (this.alphaPos.y <= 0.08 && Math.abs(this.alphaVelY) < 0.2) {
      this.alphaVelY = 8.4;
      this.alphaPos.y = 0.08;
      this.crouchToggle = false;
      sound.playLure();
    }
  }

  public actionBite(): void {
    // Allow biting roaming military patrol guards in the open world!
    for (const guard of this.patrols) {
      if (!guard.alive) continue;
      const d = Math.hypot(guard.pos.x - this.alphaPos.x, guard.pos.z - this.alphaPos.z);
      if (d < 3.4) {
        guard.alive = false;
        sound.playBite();
        this.cameraRig.addPunch(0.5);
        this.callbacks.onLootDiscovery(10, 0, 'Patrol ambushed! +10 Supplies scavenged.');
        this.showToast('PATROL AMBUSHED • +10 SUPPLIES');
        return;
      }
    }
    this.actionInteract();
  }

  public actionInteract(): void {
    const nearest = this.findNearestInteractable();
    if (!nearest) return;
    sound.playClick();
    nearest.onInteract();
  }

  public openMap(): void {
    this.callbacks.onOpenValleyMap(this.getPlayerPos());
  }

  private showToast(msg: string): void {
    this.activeBarkText = msg;
    this.activeBarkTimer = 3.5;
  }

  private buildValleyTerrain(): void {
    // Expansive moonlit valley floor
    const groundGeo = new THREE.PlaneGeometry(240, 240);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x263844,
      roughness: 0.92,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // River running east-west near Haven Creek
    const riverGeo = new THREE.PlaneGeometry(240, 14);
    riverGeo.rotateX(-Math.PI / 2);
    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x163854,
      roughness: 0.22,
      metalness: 0.35,
    });
    const river = new THREE.Mesh(riverGeo, riverMat);
    river.position.set(0, 0.04, 2);
    this.scene.add(river);

    // Wooden/concrete bridge connecting Haven Creek across the river
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.5, 18),
      new THREE.MeshStandardMaterial({ color: 0x6b5c4d, roughness: 0.85 })
    );
    bridge.position.set(0, 0.25, 2);
    bridge.receiveShadow = true;
    this.scene.add(bridge);

    // Valley gravel road network linking Base → Haven Creek → Outposts
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.95 });
    const addRoad = (x1: number, z1: number, x2: number, z2: number, w = 5.4) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, len), roadMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -Math.atan2(x2 - x1, z2 - z1);
      mesh.position.set((x1 + x2) * 0.5, 0.06, (z1 + z2) * 0.5);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };
    addRoad(-58, 58, 0, 16);
    addRoad(-58, 58, -46, -8);
    addRoad(0, 16, 52, 18);
    addRoad(0, 16, 8, -78);
    addRoad(-46, -8, -34, -60);
    addRoad(52, 18, 54, -48);
    addRoad(-34, -60, 8, -78);
    addRoad(54, -48, 8, -78);

    // Pine trees scattered cleanly around the valley perimeter & forests
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.9 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e4635, roughness: 0.85 });
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.2, 6);
    const coneGeo = new THREE.ConeGeometry(2.1, 5.4, 7);

    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 110; i++) {
      const x = (rand() - 0.5) * 205;
      const z = (rand() - 0.5) * 205;
      if (Math.abs(z - 2) < 11) continue; // keep out of river
      const nearLandmark = WORLD_LANDMARKS.some((lm) => Math.hypot(lm.pos.x - x, lm.pos.z - z) < 18);
      if (nearLandmark) continue;

      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.1;
      const cone = new THREE.Mesh(coneGeo, foliageMat);
      cone.position.y = 4.2;
      cone.castShadow = true;
      tree.add(trunk, cone);
      tree.position.set(x, 0, z);
      const sc = 0.85 + rand() * 0.55;
      tree.scale.setScalar(sc);
      this.scene.add(tree);
    }
  }

  private buildWalkableBase(): void {
    const bx = -58;
    const bz = 58;

    // Concrete base pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.2, 26),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 })
    );
    pad.position.set(bx, 0.05, bz);
    pad.receiveShadow = true;
    this.scene.add(pad);

    // Open garage shelter + War Table
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const garageBack = new THREE.Mesh(new THREE.BoxGeometry(11, 4.2, 0.6), roofMat);
    garageBack.position.set(bx, 2.1, bz - 8);
    garageBack.castShadow = true;
    this.scene.add(garageBack);

    const warTable = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.0, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
    );
    warTable.position.set(bx, 0.55, bz - 5);
    warTable.castShadow = true;
    const mapTop = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 1.8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    mapTop.rotation.x = -Math.PI / 2;
    mapTop.position.set(bx, 1.07, bz - 5);
    this.scene.add(warTable, mapTop);

    const tableLight = new THREE.PointLight(0xf59e0b, 3.2, 16);
    tableLight.position.set(bx, 3.8, bz - 5);
    this.scene.add(tableLight);

    this.interactables.push({
      id: 'base_war_table',
      label: 'WAR TABLE (MAP)',
      kind: 'armory',
      pos: new THREE.Vector3(bx, 0, bz - 4.2),
      radius: 3.4,
      onInteract: () => this.callbacks.onOpenValleyMap(this.getPlayerPos()),
    });

    // 3 Physical Zombie Pens (Normie, Crawler, Brute)
    const penSpecs: { zClass: ZombieClass; ox: number; oz: number; color: number; label: string }[] = [
      { zClass: 'normie', ox: -9, oz: 2, color: 0x4ade80, label: 'NORMIE PEN' },
      { zClass: 'crawler', ox: 0, oz: 8, color: 0x38bdf8, label: 'CRAWLER PEN' },
      { zClass: 'brute', ox: 9, oz: 2, color: 0xf59e0b, label: 'BRUTE PEN' },
    ];

    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.5 });

    for (const p of penSpecs) {
      const cx = bx + p.ox;
      const cz = bz + p.oz;
      const penGroup = new THREE.Group();
      penGroup.position.set(cx, 0, cz);

      // Pen fence rails
      for (const side of [-3, 3]) {
        const railZ = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 0.14), fenceMat);
        railZ.position.set(0, 0.6, side);
        const railX = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 6), fenceMat);
        railX.position.set(side, 0.6, 0);
        penGroup.add(railZ, railX);
      }

      // Glowing class sign beacon
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.35, 0.2),
        new THREE.MeshBasicMaterial({ color: p.color })
      );
      beacon.position.set(0, 1.5, -3.0);
      penGroup.add(beacon);

      this.scene.add(penGroup);

      this.pens.push({
        zClass: p.zClass,
        center: new THREE.Vector3(cx, 0, cz),
        rigs: [],
      });

      this.interactables.push({
        id: `pen_${p.zClass}`,
        label: p.label,
        kind: 'cache',
        pos: new THREE.Vector3(cx, 0, cz),
        radius: 4.8,
        onInteract: () => this.callbacks.onOpenPen(p.zClass),
      });
    }

    this.rebuildPenZombies();
  }

  private rebuildPenZombies(): void {
    for (const pen of this.pens) {
      for (const item of pen.rigs) {
        this.scene.remove(item.rig.group);
      }
      pen.rigs = [];

      const count = Math.min(5, Math.max(0, this.save.roster[pen.zClass]));
      for (let i = 0; i < count; i++) {
        const rig = createZombieMesh(pen.zClass);
        const angle = (i / Math.max(1, count)) * Math.PI * 2;
        const radius = 0.9 + (i % 2) * 0.8;
        rig.group.position.set(
          pen.center.x + Math.cos(angle) * radius,
          0,
          pen.center.z + Math.sin(angle) * radius
        );
        this.scene.add(rig.group);
        pen.rigs.push({ rig, angle, speed: 0.45 + (i % 3) * 0.18, radius });
      }
    }
  }

  private buildHavenCreekTown(): void {
    const tx = 0;
    const tz = 18;

    // Warm town plaza ground
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 17, 0.16, 20),
      new THREE.MeshStandardMaterial({ color: 0x4c4238, roughness: 0.9 })
    );
    plaza.position.set(tx, 0.04, tz);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Cozy timber cabins + Mags' Workshop
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b2a22, roughness: 0.8 });
    const cabinOffsets = [
      { x: -11, z: -4, w: 6.5, d: 5.5 },
      { x: 11, z: -2, w: 7.0, d: 5.5 }, // Mags' workshop!
      { x: -9, z: 9, w: 6.0, d: 5.0 },
    ];
    for (const c of cabinOffsets) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(c.w, 3.6, c.d), cabinMat);
      body.position.set(tx + c.x, 1.8, tz + c.z);
      body.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(c.w, c.d) * 0.78, 2.2, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(tx + c.x, 4.7, tz + c.z);
      this.scene.add(body, roof);
    }

    // Warm golden town lanterns
    const lanternLight = new THREE.PointLight(0xffb454, 4.8, 34);
    lanternLight.position.set(tx, 5.5, tz);
    this.scene.add(lanternLight);

    // Center town campfire
    const fireGlow = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.1, 7),
      new THREE.MeshBasicMaterial({ color: 0xff8c24 })
    );
    fireGlow.position.set(tx, 0.55, tz);
    this.scene.add(fireGlow);

    // Mags the Shopkeeper outside her workshop
    const magsRig = createHumanMesh('civilian');
    magsRig.group.position.set(tx + 7.2, 0, tz - 1.5);
    magsRig.group.rotation.y = -Math.PI * 0.5;
    this.scene.add(magsRig.group);
    this.townNpcs.push({ rig: magsRig, pos: magsRig.group.position.clone(), yaw: -Math.PI * 0.5 });

    this.interactables.push({
      id: 'haven_shop',
      label: "MAGS' SHOP",
      kind: 'armory',
      pos: magsRig.group.position.clone(),
      radius: 3.6,
      onInteract: () => this.callbacks.onOpenShop(),
    });

    // 3 Friendly, accepting Haven Creek locals
    const localCoords = [
      { x: tx - 3.2, z: tz - 1.8, yaw: 0.7 },
      { x: tx + 2.6, z: tz + 2.8, yaw: -2.2 },
      { x: tx - 4.8, z: tz + 5.2, yaw: 1.4 },
    ];
    localCoords.forEach((loc, idx) => {
      const rig = createHumanMesh('civilian');
      rig.group.position.set(loc.x, 0, loc.z);
      rig.group.rotation.y = loc.yaw;
      this.scene.add(rig.group);
      this.townNpcs.push({ rig, pos: rig.group.position.clone(), yaw: loc.yaw });

      const beats = TOWN_LOCAL_DIALOGUES[idx % TOWN_LOCAL_DIALOGUES.length];
      this.interactables.push({
        id: `haven_local_${idx}`,
        label: 'TALK TO LOCAL',
        kind: 'cache',
        pos: rig.group.position.clone(),
        radius: 3.0,
        onInteract: () => this.callbacks.onTalkNpc(beats),
      });
    });
  }

  private buildOutpostLandmarks(): void {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.88 });

    for (const lm of WORLD_LANDMARKS) {
      if (lm.kind !== 'outpost' || !lm.levelId) continue;

      const g = new THREE.Group();
      g.position.set(lm.pos.x, 0, lm.pos.z);

      // Perimeter gate posts & watchtower silhouette
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.6, 0.8), wallMat);
      postL.position.set(-3.2, 1.8, 4);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.6, 0.8), wallMat);
      postR.position.set(3.2, 1.8, 4);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.6, 0.9), wallMat);
      lintel.position.set(0, 3.6, 4);

      const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, 6.2, 2.6), towerMat);
      tower.position.set(5.5, 3.1, -2);
      tower.castShadow = true;

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      beacon.position.set(0, 4.6, 4);
      this.outpostBeacons.set(lm.levelId, beacon);

      g.add(postL, postR, lintel, tower, beacon);
      this.scene.add(g);

      const levelId = lm.levelId;
      this.interactables.push({
        id: `enter_${lm.id}`,
        label: `ENTER ${lm.name}`,
        kind: 'gate',
        pos: new THREE.Vector3(lm.pos.x, 0, lm.pos.z + 4.8),
        radius: 4.5,
        onInteract: () => this.callbacks.onEnterOutpost(levelId),
      });
    }

    this.updateOutpostBeaconColors();
  }

  private updateOutpostBeaconColors(): void {
    for (const [levelId, mesh] of this.outpostBeacons) {
      const captured = Boolean(this.save.records[levelId]?.cleared);
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(captured ? 0x22c55e : 0xef4444);
    }
  }

  private buildDiscoveriesAndPatrols(): void {
    // 1. Crashed Evac Chopper discovery (East Valley)
    const cx = 52;
    const cz = 52;
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 2.2, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x3f4e3f, roughness: 0.75 })
    );
    hull.position.set(cx, 1.0, cz);
    hull.rotation.set(0.18, 0.45, -0.22);
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.8, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x3f4e3f, roughness: 0.75 })
    );
    tail.position.set(cx + 3.8, 1.3, cz - 1.6);
    tail.rotation.y = 0.45;
    const flare = new THREE.PointLight(0x22c55e, 3.0, 14);
    flare.position.set(cx, 2.5, cz);
    this.scene.add(hull, tail, flare);

    this.interactables.push({
      id: 'discovery_chopper',
      label: 'LOOT CRASHED CHOPPER',
      kind: 'cache',
      pos: new THREE.Vector3(cx, 0, cz),
      radius: 4.4,
      onInteract: () => {
        const item = this.interactables.find((i) => i.id === 'discovery_chopper');
        if (item?.used) return;
        if (item) item.used = true;
        this.callbacks.onLootDiscovery(35, 1, 'Found Elena’s evac tag + 35 Supplies + 1 C4!');
        this.showToast('CHOPPER LOOTED • +35 SUP • +1 C4');
      },
    });

    // 2. Roadside Supply Caches
    const cacheSpots: { id: string; x: number; z: number }[] = [
      { id: 'cache_west', x: -24, z: 32 },
      { id: 'cache_north', x: 24, z: -26 },
    ];
    for (const spot of cacheSpots) {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 1.1, 1.5),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 })
      );
      crate.position.set(spot.x, 0.55, spot.z);
      this.scene.add(crate);

      this.interactables.push({
        id: spot.id,
        label: 'LOOT SUPPLY DROP',
        kind: 'cache',
        pos: new THREE.Vector3(spot.x, 0, spot.z),
        radius: 3.0,
        mesh: crate,
        onInteract: () => {
          const item = this.interactables.find((i) => i.id === spot.id);
          if (item?.used) return;
          if (item) item.used = true;
          crate.visible = false;
          this.callbacks.onLootDiscovery(20, 0, 'Roadside drop scavenged: +20 Supplies.');
          this.showToast('+20 SUPPLIES SCAVENGED');
        },
      });
    }

    // 3. Roaming Military Patrols along the valley roads
    const patrolRoutes: Vec2[][] = [
      [
        { x: -30, z: 24 },
        { x: -42, z: 2 },
      ],
      [
        { x: 26, z: 16 },
        { x: 46, z: -14 },
      ],
    ];
    for (const route of patrolRoutes) {
      const rig = createHumanMesh('guard');
      const pos = new THREE.Vector3(route[0].x, 0, route[0].z);
      rig.group.position.copy(pos);
      this.scene.add(rig.group);
      this.patrols.push({ rig, pos, waypoints: route, wpIndex: 1, alive: true });
    }
  }

  private findNearestInteractable(): WorldInteractable | null {
    let best: WorldInteractable | null = null;
    let bestDist = Infinity;
    for (const item of this.interactables) {
      if (item.used) continue;
      const d = Math.hypot(item.pos.x - this.alphaPos.x, item.pos.z - this.alphaPos.z);
      if (d <= item.radius && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    return best;
  }

  private getCurrentZoneName(): string {
    for (const lm of WORLD_LANDMARKS) {
      if (Math.hypot(lm.pos.x - this.alphaPos.x, lm.pos.z - this.alphaPos.z) < 22) {
        return lm.name;
      }
    }
    return 'HALCYON VALLEY';
  }

  public update(dt: number, input: InputState): void {
    const step = Math.min(dt, 0.05);
    this.animTime += step;

    if (this.activeBarkTimer > 0) {
      this.activeBarkTimer = Math.max(0, this.activeBarkTimer - step);
      if (this.activeBarkTimer <= 0) this.activeBarkText = '';
    }

    if (Math.abs(input.cameraDeltaX) > 0.001 || Math.abs(input.cameraDeltaY) > 0.001) {
      this.cameraRig.applyOrbitDelta(input.cameraDeltaX, input.cameraDeltaY);
    }

    // Movement
    const yaw = this.cameraRig.getForwardYaw();
    const fwdX = Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = Math.sin(yaw);

    let mx = rightX * input.moveX + fwdX * input.moveY;
    let mz = rightZ * input.moveX + fwdZ * input.moveY;
    const mag = Math.hypot(mx, mz);

    const isSprinting = !this.crouchToggle && input.sprintHeld && mag > 0.15;
    let speed = 0;
    if (mag > 0.05) {
      const clamped = Math.min(1, mag);
      mx /= mag;
      mz /= mag;
      const maxSpd = this.crouchToggle ? 4.8 : isSprinting ? 10.2 : 6.8;
      speed = maxSpd * clamped;
      this.alphaPos.x = THREE.MathUtils.clamp(this.alphaPos.x + mx * speed * step, -102, 102);
      this.alphaPos.z = THREE.MathUtils.clamp(this.alphaPos.z + mz * speed * step, -102, 102);
      const targetYaw = Math.atan2(mx, mz);
      let diff = targetYaw - this.alphaFacingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.alphaFacingYaw += diff * Math.min(1, step * 12);
    }

    // Jump & gravity
    if (this.alphaPos.y > 0.01 || this.alphaVelY > 0) {
      this.alphaVelY -= 22.0 * step;
      this.alphaPos.y += this.alphaVelY * step;
      if (this.alphaPos.y <= 0) {
        this.alphaPos.y = 0;
        this.alphaVelY = 0;
      }
    }

    const rigState =
      this.alphaPos.y > 0.14
        ? 'jump'
        : this.crouchToggle
          ? 'crouch'
          : isSprinting
            ? 'sprint'
            : speed > 0.25
              ? 'move'
              : 'idle';

    this.alphaRig.group.position.copy(this.alphaPos);
    this.alphaRig.group.rotation.y = this.alphaFacingYaw;
    this.alphaRig.update(step, speed, rigState, this.animTime);

    // Animate pen zombies pacing inside their pens
    for (const pen of this.pens) {
      for (const item of pen.rigs) {
        item.angle += item.speed * step;
        const nx = pen.center.x + Math.cos(item.angle) * item.radius;
        const nz = pen.center.z + Math.sin(item.angle) * item.radius;
        const dx = nx - item.rig.group.position.x;
        const dz = nz - item.rig.group.position.z;
        item.rig.group.position.set(nx, 0, nz);
        item.rig.group.rotation.y = Math.atan2(dx, dz);
        item.rig.update(step, 1.4, 'move', this.animTime);
      }
    }

    // Animate friendly Haven Creek locals
    for (const npc of this.townNpcs) {
      npc.rig.update(step, 0, 'warm_hands', this.animTime);
    }

    // Update roaming military patrols
    for (const guard of this.patrols) {
      if (!guard.alive) {
        guard.rig.update(step, 0, 'dead', this.animTime);
        continue;
      }
      const wp = guard.waypoints[guard.wpIndex];
      const dx = wp.x - guard.pos.x;
      const dz = wp.z - guard.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.0) {
        guard.wpIndex = (guard.wpIndex + 1) % guard.waypoints.length;
      } else {
        const spd = 2.6;
        guard.pos.x += (dx / dist) * spd * step;
        guard.pos.z += (dz / dist) * spd * step;
        guard.rig.group.position.copy(guard.pos);
        guard.rig.group.rotation.y = Math.atan2(dx, dz);
        guard.rig.update(step, spd, 'move', this.animTime);
      }
    }

    this.lighting.update(step, this.alphaPos);
    this.cameraRig.update(step, this.alphaPos, 'scout', this.crouchToggle ? 'crouch' : isSprinting ? 'sprint' : 'stand');

    this.hudTimer += step;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHUD();
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.cameraRig.camera);
  }

  public getHUDState(): MissionHUDState {
    const near = this.findNearestInteractable();
    const canBitePatrol = this.patrols.some(
      (g) => g.alive && Math.hypot(g.pos.x - this.alphaPos.x, g.pos.z - this.alphaPos.z) < 3.4
    );
    const zone = this.getCurrentZoneName();
    return {
      phase: 'scout',
      levelId: 'open_world',
      levelName: zone,
      isTutorialMission: false,
      tutorialHint: this.activeBarkText || `${zone} — Explore, visit Haven Creek, or approach an Outpost.`,
      alphaHp: 100,
      alphaMaxHp: 100,
      suspicion: 0,
      baseAlerted: false,
      inShadow: false,
      alarmTriggered: false,
      alarmsRemaining: 0,
      isCrouching: this.crouchToggle,
      isSprinting: false,
      isDiving: false,
      elevationY: this.alphaPos.y,
      insideBuildingLabel: null,
      humansRemaining: this.patrols.filter((g) => g.alive).length,
      humansTotal: this.patrols.length,
      civiliansRemaining: 0,
      hordeAlive: { ...this.save.roster },
      totalHordeAlive: this.save.roster.normie + this.save.roster.crawler + this.save.roster.brute,
      stagedUnassigned: { normie: 0, crawler: 0, brute: 0 },
      orders: [],
      scannedPins: [],
      goACount: 0,
      goBCount: 0,
      goAFired: false,
      goBFired: false,
      equippedWeapon: this.save.equippedWeapon,
      unlockedWeapons: [...this.save.unlockedWeapons],
      ammo: 12,
      maxAmmo: 12,
      canBite: canBitePatrol,
      biteIsStealth: canBitePatrol,
      biteTargetLabel: canBitePatrol ? 'AMBUSH PATROL' : '',
      canInteract: Boolean(near),
      interactKind: near ? near.kind : null,
      interactLabel: near ? near.label : '',
      c4Available: this.save.c4Stock,
      c4PlantedCount: 0,
      activeBark: null,
      scoutedPercent: 100,
      activeCounters: [],
      slowMoActive: false,
      goCinematicLabel: '',
      blueprintUnlocked: false,
      isJumping: this.alphaPos.y > 0.14,
      zoneName: zone,
      worldMapAvailable: true,
    };
  }

  private emitHUD(): void {
    this.callbacks.onHUDUpdate(this.getHUDState());
  }

  public dispose(): void {
    this.lighting.dispose();
  }
}
