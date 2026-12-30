import * as THREE from 'three';
import type { AssetLoader, SkyMood } from '../assets/AssetLoader';
import { CharacterRig } from '../assets/CharacterRig';
import { FpsWeaponRig, type FpWeaponId } from '../assets/FpsWeaponRig';
import type { RealAudio, ScoreMood } from '../assets/RealAudio';
import {
  applyPlayerHit,
  canStartBite,
  computeCoverLean,
  createBiteState,
  createPlayerVitals,
  evaluateAdsHeadLock,
  interruptBiteOnHit,
  raycastGuardShot,
  startBite,
  tickBite,
  tickPlayerVitals,
  type PlayerStance,
  type PlayerVitals,
} from '../sim/CombatRules';
import {
  CompanionSim,
  HERO_ROLE_STATS,
  type CompanionEnv,
  type HeroClassId,
  type OrderTarget,
} from '../sim/CompanionAI';
import {
  GuardSim,
  propagateNoise,
  triggerBlackout,
  triggerRally,
  type GuardEnv,
} from '../sim/GuardAI';
import {
  angleDiffRad,
  clamp,
  computeLightLevel,
  dist2,
  hasLOS,
  lerp,
  resolveCircleBoxes,
  yawToRad,
  type DoorSim,
  type V2,
  type WindowPortal,
  type WorldBounds,
} from '../sim/NavWorld';
import { campaignStore, type CampaignZoneId } from '../state/CampaignStore';
import { buildCampaignZone } from '../world/CampaignZones';
import type { MapRectMeta, ValleyData, WorldGear } from '../world/ValleyWorld';
import type { CoopHUDInfo, InputState } from '../../types';

export type SessionMode = 'title' | 'play' | 'crane_hold' | 'paused' | 'victory' | 'defeat';
export type EquippedToolId = FpWeaponId | 'stone' | 'c4';

export interface CompanionHUDView {
  slot: 1 | 2;
  cls: HeroClassId;
  name: string;
  portrait: string;
  hp: number;
  maxHp: number;
  rank: number;
  statusTag: string;
  alive: boolean;
  syncArmed: boolean;
  x: number;
  z: number;
}

export interface ValleyHUDState {
  zoneId: CampaignZoneId;
  zoneTitle: string;
  mode: SessionMode;
  objective: string;
  supply: number;
  instinctUnlocked: boolean;
  hits: number;
  maxHits: number;
  stance: PlayerStance;
  grounded: boolean;
  shine: number;
  weapon: EquippedToolId;
  ammo: number;
  maxAmmo: number;
  adsActive: boolean;
  coverNear: boolean;
  coverLeanActive: boolean;
  headLockProgress: number;
  headLocked: boolean;
  biteActive: boolean;
  biteProgress: number;
  pulseActive: boolean;
  pulseCooldown: number;
  actLabel: string;
  actEnabled: boolean;
  actKind: 'bite' | 'sync_bite' | 'fire' | 'interact' | 'climb' | 'jump' | 'none';
  lensLabel: string;
  suspicionMax: number;
  alertYawRelRad: number;
  alertVisible: boolean;
  hurtFlash: number;
  subtitle: string;
  subtitleSpeaker: string;
  companions: [CompanionHUDView, CompanionHUDView];
  craneSlot: 1 | 2 | null;
  craneTargetLabel: string;
  mood: SkyMood;
  mainsPower: boolean;
  alarmDisabled: boolean;
  radioCaptured: boolean;
  guardsAlive: number;
  guardsTotal: number;
  pulledCount: number;
  playerX: number;
  playerZ: number;
  playerYawRad: number;
  worldBounds: WorldBounds;
  mapOutlineRects: MapRectMeta[];
  coop?: CoopHUDInfo;
  radarGuards: Array<{ id: string; x: number; z: number; yaw: number; state: string; pulsed: boolean; alive: boolean; role: string }>;
  radarGear: Array<{ id: string; kind: string; label: string; x: number; z: number; used: boolean }>;
  radarDoors: Array<{ id: string; x: number; z: number; broken: boolean; open: boolean; kind: string }>;
  radarWindows: Array<{ id: string; x: number; z: number; kind: 'window' | 'vault'; broken: boolean }>;
}

export interface ValleySessionCallbacks {
  onHudUpdate: (state: ValleyHUDState) => void;
  onOpenGearSheet: () => void;
  onOutcome: (
    victory: boolean,
    stats: { guardsDown: number; pulled: number; elapsed: number; zoneId: CampaignZoneId; nextZoneId: CampaignZoneId | null; reward: number }
  ) => void;
}

interface TracerFx {
  line: THREE.Line;
  life: number;
}

interface PlantedC4 {
  pos: V2;
  y: number;
  fuse: number;
  mesh: THREE.Mesh;
}

interface MantleState {
  active: boolean;
  portalId: string | null;
  from: V2;
  to: V2;
  startY: number;
  peakY: number;
  elapsed: number;
  duration: number;
}

const GRAVITY = 19.2;
const JUMP_VEL = 6.7;

export class ValleySession {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly valley: ValleyData;
  public readonly zoneId: CampaignZoneId;
  public readonly guards: GuardSim[] = [];
  public readonly companions: CompanionSim[] = [];
  public readonly vitals: PlayerVitals;
  public readonly biteState = createBiteState();

  private readonly assets: AssetLoader;
  private readonly audio: RealAudio;
  private readonly callbacks: ValleySessionCallbacks;
  private readonly weaponRig: FpsWeaponRig;
  private readonly guardRigs = new Map<string, CharacterRig>();
  private readonly compRigs = new Map<number, CharacterRig>();
  private readonly tracers: TracerFx[] = [];
  private readonly plantedC4s: PlantedC4[] = [];
  private readonly pulseRing: THREE.Mesh;
  private readonly craneMarker: THREE.Mesh;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private skyDome: THREE.Mesh | null = null;
  private partnerRig: CharacterRig | null = null;
  private coopHud: CoopHUDInfo | undefined;

  public mode: SessionMode = 'title';
  public mood: SkyMood = 'dawn';
  public playerPos: V2 = { x: 4.5, z: 59.5 };
  public playerYaw = Math.PI;
  public playerPitch = -0.02;
  public playerSpeed = 0;
  public playerJumpY = 0;
  public playerVy = 0;
  public grounded = true;
  public stance: PlayerStance = 'stand';
  public adsActive = false;
  public equippedWeapon: FpWeaponId = 'none';
  public equippedTool: EquippedToolId = 'none';
  public ammo: Record<EquippedToolId, number> = { none: 0, hatchet: 0, pistol: 4, rifle: 0, stone: 4, c4: 2 };
  public unlockedRifle = false;
  public unlockedPistol = false;
  public unlockedStone = false;
  public unlockedC4 = false;
  public instinctUnlocked = false;
  public mainsPower = true;
  public alarmDisabled = false;
  public radioCaptured = false;
  public shine = 0.55;
  public pulledTotal = 0;
  public timeSec = 0;

  private selectedClasses: [HeroClassId, HeroClassId] = ['brute', 'skittish'];
  private mantle: MantleState = {
    active: false,
    portalId: null,
    from: { x: 0, z: 0 },
    to: { x: 0, z: 0 },
    startY: 0,
    peakY: 1.2,
    elapsed: 0,
    duration: 0.4,
  };
  private craneSlot: 1 | 2 | null = null;
  private craneTarget: OrderTarget | null = null;
  private craneCamPos = new THREE.Vector3(4, 6, 65);
  private craneCamLook = new THREE.Vector3(4, 1, 45);
  private fireCooldown = 0;
  private headLockId: string | null = null;
  private headLockTimer = 0;
  private headLockProgress = 0;
  private pulseTimer = 0;
  private pulseCooldown = 0;
  private hurtFlash = 0;
  private stepTimer = 0;
  private subtitle = '';
  private subtitleSpeaker = '';
  private subtitleTimer = 0;
  private shineTick = 0;
  private hudTick = 0;
  private leanState = { active: false, nearCover: false, offsetX: 0, offsetY: 0, offsetZ: 0, rollRad: 0, coverExposed: false };
  private smoothLean = { x: 0, y: 0, z: 0, roll: 0 };
  private eyeYCur = 1.62;
  private orbitAngle = 0;
  private lastLookDx = 0;
  private lastLookDy = 0;
  private recoilPitch = 0;

  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  constructor(
    assets: AssetLoader,
    audio: RealAudio,
    callbacks: ValleySessionCallbacks,
    initialClasses: [HeroClassId, HeroClassId] = ['brute', 'skittish'],
    maxHits = 3,
    zoneId: CampaignZoneId = 'haven_road'
  ) {
    this.assets = assets;
    this.audio = audio;
    this.callbacks = callbacks;
    this.zoneId = zoneId;
    this.selectedClasses = [initialClasses[0], initialClasses[1]];

    const save = campaignStore.getState();
    const effectiveMaxHits = maxHits + (save.unlockedSkills.tough_hide ? 1 : 0);
    this.vitals = createPlayerVitals(effectiveMaxHits);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.08, 300);
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0xaec0dc, 0x453d34, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcf9b, 2.2);
    this.sunLight.position.set(28, 34, -22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 52;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);

    this.valley = buildCampaignZone(zoneId, assets);
    this.scene.add(this.valley.group);
    this.playerPos = { ...this.valley.playerStart };
    this.playerYaw = this.valley.playerStartYaw;

    // Gradual RPG loadout rules:
    // Zone 1 (escape_pen) starts unarmed if pistol not yet unlocked; Zone 2+ grants Pistol once unlocked or in Haven Road
    this.syncProgressionFromStore();
    if (zoneId !== 'escape_pen') {
      this.unlockedPistol = true;
      this.unlockedStone = true;
    }
    const startWeapon: FpWeaponId = this.unlockedPistol ? 'pistol' : 'none';
    this.equippedWeapon = startWeapon;
    this.equippedTool = startWeapon;
    this.ammo = {
      none: 0,
      hatchet: 0,
      pistol: this.unlockedPistol ? 4 : 0,
      rifle: this.unlockedRifle ? 4 : 0,
      stone: this.unlockedStone ? 5 : 0,
      c4: this.unlockedC4 ? 2 : 0,
    };

    // Attach FP weapon rig directly to camera
    this.weaponRig = new FpsWeaponRig(assets, this.scene);
    this.weaponRig.setWeapon(this.equippedWeapon);
    this.camera.add(this.weaponRig.group);

    // Acoustic Predator Pulse expanding ground ring
    this.pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x66b8de,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      })
    );
    this.pulseRing.rotation.x = -Math.PI / 2;
    this.pulseRing.visible = false;
    this.scene.add(this.pulseRing);

    // Subtle crane target ring marker
    this.craneMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.95, 28),
      new THREE.MeshBasicMaterial({ color: 0xd93829, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    this.craneMarker.rotation.x = -Math.PI / 2;
    this.craneMarker.visible = false;
    this.scene.add(this.craneMarker);

    // Bullet tracer pool
    for (let i = 0; i < 6; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
      const mat = new THREE.LineBasicMaterial({ color: 0xffc882, transparent: true, opacity: 0.85 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.scene.add(line);
      this.tracers.push({ line, life: 0 });
    }

    // Spawn guards + active companions (Zone 1 starts solo unless player already captured it!)
    this.spawnGuards();
    const allowStartPack = this.valley.startCompanionsEnabled || save.capturedZones.includes('escape_pen');
    if (allowStartPack) {
      this.spawnCompanions(this.selectedClasses);
    }

    const meta = campaignStore.getZoneMeta(zoneId);
    void this.setMood(meta.mood);
  }

  public syncProgressionFromStore(): void {
    const st = campaignStore.getState();
    this.instinctUnlocked = st.unlockedSkills.instinct;
    this.unlockedStone = st.unlockedSkills.stone || this.unlockedStone;
    this.unlockedPistol = st.unlockedSkills.pistol || this.unlockedPistol;
    this.unlockedC4 = st.unlockedSkills.c4 || this.unlockedC4;
    this.unlockedRifle = st.unlockedSkills.rifle || this.unlockedRifle;
    if (this.unlockedStone && this.ammo.stone === 0) this.ammo.stone = 5;
    if (this.unlockedC4 && this.ammo.c4 === 0) this.ammo.c4 = 2;
    const wantMax = 3 + (st.unlockedSkills.tough_hide ? 1 : 0);
    this.vitals.maxHits = Math.max(this.vitals.maxHits, wantMax);
  }

  public async setMood(mood: SkyMood): Promise<void> {
    this.mood = mood;
    const sky = await this.assets.loadSkyEnv(mood);
    this.scene.environment = sky.envMap;
    if (this.skyDome) this.scene.remove(this.skyDome);
    this.skyDome = sky.dome;
    this.scene.add(this.skyDome);

    if (mood === 'dawn') {
      this.scene.fog = new THREE.FogExp2(0x9a8f82, 0.0115);
      this.sunLight.color.setHex(0xffd09a);
      this.sunLight.intensity = 2.35;
      this.sunLight.position.set(24, 22, -32);
      this.hemiLight.color.setHex(0xa8bbd8);
      this.hemiLight.groundColor.setHex(0x4b3f32);
      this.hemiLight.intensity = 0.85;
      this.valley.searchlight.intensity = 10;
    } else {
      this.scene.fog = new THREE.FogExp2(0x0c1320, 0.0185);
      this.sunLight.color.setHex(0x8aa8d8);
      this.sunLight.intensity = 0.65;
      this.sunLight.position.set(-20, 28, -20);
      this.hemiLight.color.setHex(0x283a5c);
      this.hemiLight.groundColor.setHex(0x11151d);
      this.hemiLight.intensity = 0.55;
      this.valley.searchlight.intensity = this.mainsPower ? 48 : 0;
    }
  }

  private spawnGuards(): void {
    for (const r of this.guardRigs.values()) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.guardRigs.clear();
    this.guards.length = 0;

    for (const def of this.valley.guardDefs) {
      const sim = new GuardSim(def);
      this.guards.push(sim);
      const look = def.role === 'heavy' ? 'heavy' : def.role === 'commander' ? 'burn' : 'guard';
      const rig = new CharacterRig(this.assets, look, { showInk: true });
      const gun = this.assets.clonePropSync(def.role === 'commander' ? 'service_pistol' : 'bolt_action_rifle_7_62');
      rig.attachWeapon(gun, def.role === 'commander' ? 'pistol' : 'rifle');
      rig.setTransform(sim.x, this.valley.getGroundY(sim.x, sim.z) + sim.y, sim.z, sim.facingYaw, 1, true);
      this.scene.add(rig.root);
      this.guardRigs.set(sim.id, rig);
    }
  }

  public spawnCompanions(classes: [HeroClassId, HeroClassId]): void {
    this.selectedClasses = [classes[0], classes[1]];
    for (const r of this.compRigs.values()) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.compRigs.clear();
    this.companions.length = 0;

    const ranks = campaignStore.getState().heroRanks;
    const starts: V2[] = [
      { x: this.playerPos.x - 2.3, z: this.playerPos.z - 2.8 },
      { x: this.playerPos.x + 2.1, z: this.playerPos.z - 2.4 },
    ];
    for (let i = 0; i < 2; i++) {
      const cls = classes[i];
      const rank = ranks[cls] ?? 1;
      const sim = new CompanionSim((i + 1) as 1 | 2, cls, starts[i], this.playerYaw, rank);
      this.companions.push(sim);
      const stats = HERO_ROLE_STATS[cls];
      const rig = new CharacterRig(this.assets, stats.look, {
        showInk: true,
        eyeColor: i === 0 ? 0xe86a24 : 0x66b8de,
      });
      if (cls === 'kamikaze') {
        const tank = this.assets.clonePropSync('propane_tank');
        rig.attachPropToSpine(tank, [-0.04, -0.18, -0.02], [0, 0, Math.PI / 2], 0.54);
      }
      rig.setTransform(sim.x, this.valley.getGroundY(sim.x, sim.z), sim.z, sim.yawRad, 1, true);
      this.scene.add(rig.root);
      this.compRigs.set(sim.slot, rig);
    }
  }

  private recruitRescuedCompanion(cls: HeroClassId, pos: V2): void {
    campaignStore.unlockHero(cls);
    const ranks = campaignStore.getState().heroRanks;
    const slot: 1 | 2 = this.companions.length === 0 ? 1 : 2;
    const existing = this.companions.findIndex((c) => c.slot === slot);
    if (existing >= 0) {
      const oldRig = this.compRigs.get(slot);
      if (oldRig) {
        this.scene.remove(oldRig.root);
        oldRig.dispose();
        this.compRigs.delete(slot);
      }
      this.companions.splice(existing, 1);
    }
    const sim = new CompanionSim(slot, cls, { x: pos.x, z: pos.z + 1.0 }, this.playerYaw, ranks[cls] ?? 1);
    this.companions.push(sim);
    const stats = HERO_ROLE_STATS[cls];
    const rig = new CharacterRig(this.assets, stats.look, {
      showInk: true,
      eyeColor: slot === 1 ? 0xe86a24 : 0x66b8de,
    });
    if (cls === 'kamikaze') {
      const tank = this.assets.clonePropSync('propane_tank');
      rig.attachPropToSpine(tank, [-0.04, -0.18, -0.02], [0, 0, Math.PI / 2], 0.54);
    }
    rig.setTransform(sim.x, this.valley.getGroundY(sim.x, sim.z), sim.z, sim.yawRad, 1, true);
    this.scene.add(rig.root);
    this.compRigs.set(slot, rig);
  }

  public enterPlay(): void {
    this.mode = 'play';
    this.audio.unlock();
    const meta = campaignStore.getZoneMeta(this.zoneId);
    if (this.zoneId === 'escape_pen') {
      this.showSubtitle('BREAKOUT', 'Climb through the cell window ahead (ACT / Space). Stay low.', 5.0);
    } else {
      this.showSubtitle(meta.name.toUpperCase(), meta.brief, 4.8);
    }
  }

  public restart(): void {
    this.syncProgressionFromStore();
    this.playerPos = { ...this.valley.playerStart };
    this.playerYaw = this.valley.playerStartYaw;
    this.playerPitch = -0.02;
    this.playerJumpY = 0;
    this.playerVy = 0;
    this.grounded = true;
    this.mantle.active = false;
    this.stance = 'stand';
    this.adsActive = false;

    const startW: FpWeaponId = this.unlockedPistol || this.zoneId !== 'escape_pen' ? 'pistol' : 'none';
    this.equippedWeapon = startW;
    this.equippedTool = startW;
    this.weaponRig.setWeapon(startW);
    this.ammo = {
      none: 0,
      hatchet: 0,
      pistol: this.unlockedPistol || this.zoneId !== 'escape_pen' ? 4 : 0,
      rifle: this.unlockedRifle ? 4 : 0,
      stone: this.unlockedStone || this.zoneId !== 'escape_pen' ? 5 : 0,
      c4: this.unlockedC4 ? 2 : 0,
    };

    this.mainsPower = true;
    this.alarmDisabled = false;
    this.radioCaptured = false;
    this.pulledTotal = 0;
    this.vitals.hits = 0;
    this.vitals.down = false;
    this.vitals.recoverTimer = 0;
    this.vitals.staggerTimer = 0;
    this.biteState.active = false;
    this.pulseTimer = 0;
    this.pulseCooldown = 0;

    // Clear planted C4s
    for (const c4 of this.plantedC4s) this.scene.remove(c4.mesh);
    this.plantedC4s.length = 0;

    this.setMainsPower(true);
    for (const d of this.valley.doors) {
      d.broken = false;
      d.open = false;
      d.hp = d.maxHp;
      d.box.off = false;
      const m = this.valley.doorMeshes.get(d.id);
      if (m) {
        m.visible = true;
        m.rotation.x = 0;
      }
    }
    for (const w of this.valley.windows) {
      if (w.kind === 'window') {
        w.broken = false;
        const gm = this.valley.windowMeshes.get(w.id);
        if (gm) gm.visible = true;
      }
    }
    for (const g of this.valley.gear) {
      g.used = false;
      if (g.beacon) g.beacon.visible = true;
      if (g.mesh && g.kind !== 'camp_station' && g.kind !== 'car_alarm') g.mesh.visible = true;
    }
    this.spawnGuards();
    const save = campaignStore.getState();
    const allowPack = this.valley.startCompanionsEnabled || save.capturedZones.includes('escape_pen');
    if (allowPack) {
      this.spawnCompanions(this.selectedClasses);
    } else {
      for (const r of this.compRigs.values()) {
        this.scene.remove(r.root);
        r.dispose();
      }
      this.compRigs.clear();
      this.companions.length = 0;
    }
    this.mode = 'play';
    this.emitHud();
  }

  public setMode(mode: SessionMode): void {
    this.mode = mode;
    if (mode !== 'crane_hold') {
      this.craneSlot = null;
      this.craneMarker.visible = false;
    }
  }

  public cycleWeapon(): void {
    const order: EquippedToolId[] = ['none'];
    if (this.unlockedStone) order.push('stone');
    if (this.unlockedPistol) order.push('pistol');
    if (this.unlockedRifle) order.push('rifle');
    if (this.unlockedC4) order.push('c4');
    order.push('hatchet');
    const idx = order.indexOf(this.equippedTool);
    this.setTool(order[(idx + 1) % order.length]);
  }

  public setWeapon(w: FpWeaponId): void {
    this.equippedWeapon = w;
    this.equippedTool = w;
    this.weaponRig.setWeapon(w);
    if (w !== 'pistol' && w !== 'rifle') this.adsActive = false;
    this.audio.play('click');
  }

  public setTool(t: EquippedToolId): void {
    this.equippedTool = t;
    if (t === 'pistol' || t === 'rifle' || t === 'hatchet' || t === 'none') {
      this.equippedWeapon = t;
      this.weaponRig.setWeapon(t);
    } else {
      this.equippedWeapon = 'none';
      this.weaponRig.setWeapon('none');
      this.adsActive = false;
    }
    this.audio.play('click');
  }

  public toggleCrouch(): void {
    if (this.mantle.active) return;
    if (this.stance === 'crouch') {
      this.stance = 'stand';
    } else {
      this.stance = 'crouch';
    }
  }

  public setProne(prone: boolean): void {
    if (this.mantle.active) return;
    this.stance = prone ? 'prone' : 'stand';
    if (prone) this.adsActive = false;
  }

  public toggleLensOrAds(): void {
    if (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle') {
      this.adsActive = !this.adsActive;
      this.audio.play('click');
    } else {
      this.triggerAcousticPulse();
    }
  }

  public setAds(active: boolean): void {
    if (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle') {
      this.adsActive = active;
    }
  }

  /**
   * Finds a climbable building window or vaultable cover barrier directly in front of Cole.
   */
  public findClimbPortal(preferredKind?: 'window' | 'vault'): WindowPortal | null {
    let best: WindowPortal | null = null;
    let bestDist = 2.05;
    for (const w of this.valley.windows) {
      if (preferredKind && w.kind !== preferredKind) continue;
      const d = dist2(this.playerPos, w.mid);
      if (d > bestDist) continue;
      const toW = yawToRad(this.playerPos, w.mid);
      if (Math.abs(angleDiffRad(this.playerYaw, toW)) > 1.32) continue;
      bestDist = d;
      best = w;
    }
    return best;
  }

  private startMantle(portal: WindowPortal): boolean {
    if (this.mantle.active || this.biteState.active || this.vitals.down) return false;
    const dA = dist2(this.playerPos, portal.sideA);
    const dB = dist2(this.playerPos, portal.sideB);
    const dest = dA < dB ? portal.sideB : portal.sideA;

    if (!portal.broken) {
      portal.broken = true;
      const gm = this.valley.windowMeshes.get(portal.id);
      if (gm) gm.visible = false;
      this.audio.play('gate', portal.mid);
      const quietStep = campaignStore.getState().unlockedSkills.silent_step;
      propagateNoise(this.guards, portal.mid, quietStep ? 5 : 9, this.makeGuardEnv());
      this.showSubtitle('WINDOW', 'Glass shattered — climbing inside!', 2.2);
    } else {
      this.audio.play('step', portal.mid);
    }

    const fast = campaignStore.getState().unlockedSkills.silent_step;
    this.adsActive = false;
    this.stance = 'crouch';
    this.playerVy = 0;
    this.grounded = false;
    this.mantle = {
      active: true,
      portalId: portal.id,
      from: { x: this.playerPos.x, z: this.playerPos.z },
      to: { x: dest.x, z: dest.z },
      startY: this.playerJumpY,
      peakY: Math.max(0.95, portal.sillY - this.valley.getGroundY(portal.mid.x, portal.mid.z) + 0.22),
      elapsed: 0,
      duration: fast ? 0.30 : 0.42,
    };
    return true;
  }

  /**
   * Spacebar / mobile Jump & Window-Climb entry point.
   * Facing a window or low cover barrier climbs/vaults straight through; otherwise jumps vertically.
   */
  public jumpOrClimb(): boolean {
    if (this.mode !== 'play' || this.vitals.down || this.biteState.active || this.mantle.active) return false;
    const win = this.findClimbPortal('window') ?? this.findClimbPortal('vault');
    if (win) {
      return this.startMantle(win);
    }
    if (!this.grounded) return false;
    if (this.stance === 'prone') {
      this.stance = 'stand';
    }
    this.playerVy = JUMP_VEL;
    this.grounded = false;
    this.adsActive = false;
    this.audio.play('step', this.playerPos);
    return true;
  }

  public throwStone(): boolean {
    if (!this.unlockedStone || this.ammo.stone <= 0) return false;
    this.ammo.stone--;
    const land: V2 = {
      x: clamp(this.playerPos.x + Math.sin(this.playerYaw) * 11.5, this.valley.bounds.x0 + 1, this.valley.bounds.x1 - 1),
      z: clamp(this.playerPos.z + Math.cos(this.playerYaw) * 11.5, this.valley.bounds.z0 + 1, this.valley.bounds.z1 - 1),
    };
    this.audio.play('click', land);
    const pulled = propagateNoise(this.guards, land, 13, this.makeGuardEnv());
    this.pulledTotal += pulled;
    this.showSubtitle('STONE LURE', pulled > 0 ? `Stone landed — ${pulled} guard turning to check.` : 'Stone tossed ahead.', 2.6);
    return true;
  }

  public plantC4(): boolean {
    if (!this.unlockedC4 || this.ammo.c4 <= 0) return false;
    this.ammo.c4--;
    const pos: V2 = {
      x: this.playerPos.x + Math.sin(this.playerYaw) * 1.4,
      z: this.playerPos.z + Math.cos(this.playerYaw) * 1.4,
    };
    const gy = this.valley.getGroundY(pos.x, pos.z);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.12, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xd93829, emissive: 0xd93829, emissiveIntensity: 2.2 })
    );
    mesh.position.set(pos.x, gy + 0.08, pos.z);
    this.scene.add(mesh);
    this.plantedC4s.push({ pos, y: gy, fuse: 2.5, mesh });
    this.audio.play('click', pos);
    this.showSubtitle('C4 ARMED', 'Charge live — clear blast zone (2.5s)!', 2.4);
    return true;
  }

  private detonateC4(c4: PlantedC4): void {
    this.scene.remove(c4.mesh);
    this.audio.play('boom', c4.pos);
    const radius = 7.2;
    for (const d of this.valley.doors) {
      if (!d.broken && dist2(d.mid, c4.pos) <= radius) {
        d.broken = true;
        d.open = true;
        d.box.off = true;
        const m = this.valley.doorMeshes.get(d.id);
        if (m) m.visible = false;
      }
    }
    for (const g of this.guards) {
      if (!g.alive) continue;
      const d = dist2(g, c4.pos);
      if (d <= radius) {
        const dead = g.hurt(9 * (1 - (d / radius) * 0.35), c4.pos, true);
        if (dead) {
          this.markGuardDownVisual(g);
          campaignStore.addSupply(10);
        }
      }
    }
    propagateNoise(this.guards, c4.pos, 48, this.makeGuardEnv());
    this.checkVictory();
  }

  public triggerAcousticPulse(): boolean {
    if (this.pulseCooldown > 0) return false;
    this.pulseTimer = 3.0;
    this.pulseCooldown = 3.4;
    this.audio.play('pulse');
    for (const g of this.guards) {
      if (g.alive && dist2(this.playerPos, g) <= 32) {
        g.pulseHighlightTimer = 3.0;
      }
    }
    for (const c of this.companions) {
      if (c.alive) c.pulseHighlightTimer = 3.0;
    }
    this.pulseRing.visible = true;
    this.pulseRing.position.set(this.playerPos.x, this.valley.getGroundY(this.playerPos.x, this.playerPos.z) + 0.14, this.playerPos.z);
    return true;
  }

  public startCompanionHold(slot: 1 | 2): void {
    if (this.mode !== 'play') return;
    const comp = this.companions.find((c) => c.slot === slot);
    if (!comp || !comp.alive) return;
    this.craneSlot = slot;
    this.mode = 'crane_hold';
    this.craneTarget = this.findBestAimTarget(comp.cls);
    this.updateCraneMarker();
  }

  public releaseCompanionHold(slot: 1 | 2, wasHold: boolean): void {
    const comp = this.companions.find((c) => c.slot === slot);
    if (this.mode === 'crane_hold') {
      this.mode = 'play';
      this.craneMarker.visible = false;
    }
    if (!comp || !comp.alive) {
      this.craneSlot = null;
      return;
    }
    if (wasHold && this.craneTarget) {
      comp.orderTarget(this.craneTarget, this.makeCompEnv());
      this.showSubtitle(comp.stats.name, this.craneTarget.syncMode ? 'Moving behind target — strike when ready.' : `Moving to ${this.craneTarget.label}.`, 3.0);
      this.audio.play('snarl', comp);
    } else if (!wasHold) {
      if (comp.job === 'follow' || comp.job === 'wait_wire') {
        const auto = this.findBestAimTarget(comp.cls);
        if (auto) {
          comp.orderTarget(auto, this.makeCompEnv());
          this.showSubtitle(comp.stats.name, auto.syncMode ? 'Flanking for Sync Takedown.' : `Engaging ${auto.label}.`, 2.8);
          this.audio.play('snarl', comp);
        }
      } else if (comp.job === 'sync_ready') {
        comp.executeSyncStrike(this.makeCompEnv());
      } else {
        comp.recall();
        this.showSubtitle(comp.stats.name, 'Falling back.', 2.0);
      }
    }
    this.craneSlot = null;
    this.craneTarget = null;
  }

  public orderCompanionById(slot: 1 | 2, targetId: string, syncMode = false): boolean {
    const comp = this.companions.find((c) => c.slot === slot);
    if (!comp || !comp.alive) return false;
    const cEnv = this.makeCompEnv();
    const guard = this.guards.find((g) => g.id === targetId && g.alive);
    if (guard) {
      comp.orderTarget({ kind: 'guard', id: guard.id, label: guard.def.name, pos: { x: guard.x, z: guard.z }, syncMode }, cEnv);
      this.showSubtitle(comp.stats.name, syncMode ? `Sync-holding on ${guard.def.name}.` : `Targeting ${guard.def.name}.`, 2.8);
      return true;
    }
    const door = this.valley.doors.find((d) => d.id === targetId && !d.broken);
    if (door) {
      comp.orderTarget({ kind: 'door', id: door.id, label: door.id.toUpperCase(), pos: door.mid }, cEnv);
      this.showSubtitle(comp.stats.name, `Breaching ${door.id.replace('_', ' ')}.`, 2.8);
      return true;
    }
    const gear = this.valley.gear.find((g) => g.id === targetId && !g.used);
    if (gear) {
      comp.orderTarget({
        kind: 'gear',
        id: gear.id,
        label: gear.label,
        pos: gear.pos,
        culvertEntry: gear.pos.z < 14 && comp.cls === 'crawler' ? this.valley.culvertEntry : undefined,
      }, cEnv);
      this.showSubtitle(comp.stats.name, `Heading to ${gear.label}.`, 2.8);
      return true;
    }
    return false;
  }

  public performContextAct(): void {
    if (this.mode !== 'play' || this.vitals.down || this.biteState.active || this.mantle.active) return;

    // 1. In ADS with firearm -> manual shot!
    if (this.adsActive && (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle')) {
      this.firePlayerWeapon();
      return;
    }

    // 2. Bite / Sync Bite candidate within 1.9m
    const biteGuard = this.findBiteCandidate();
    if (biteGuard) {
      startBite(this.biteState, biteGuard.id);
      this.adsActive = false;
      this.audio.play('bite', biteGuard);
      this.triggerArmedSyncCompanions();
      return;
    }

    // 3. Climbable building window directly ahead
    const climbWin = this.findClimbPortal('window');
    if (climbWin) {
      this.startMantle(climbWin);
      return;
    }

    // 4. Interactable gear within 2.6m
    const gear = this.findNearestGear();
    if (gear) {
      this.interactWithGear(gear);
      return;
    }

    // 5. Vaultable low cover barrier
    const vaultEdge = this.findClimbPortal('vault');
    if (vaultEdge) {
      this.startMantle(vaultEdge);
      return;
    }

    // 6. Equipped gadget or weapon
    if (this.equippedTool === 'stone') {
      this.throwStone();
      return;
    }
    if (this.equippedTool === 'c4') {
      this.plantC4();
      return;
    }
    if (this.equippedWeapon === 'hatchet') {
      this.weaponRig.triggerFire(this.camera);
      this.audio.play('swing');
      for (const g of this.guards) {
        if (!g.alive || dist2(this.playerPos, g) > 2.35) continue;
        if (Math.abs(angleDiffRad(this.playerYaw, yawToRad(this.playerPos, g))) < 0.75) {
          const dead = g.hurt(2.5, this.playerPos, true);
          this.audio.play('hit', g);
          if (dead) {
            this.markGuardDownVisual(g);
            campaignStore.addSupply(10);
            this.checkVictory();
          }
          this.triggerArmedSyncCompanions();
          break;
        }
      }
      return;
    }
    if (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle') {
      this.firePlayerWeapon();
      return;
    }

    // 7. Open-ground unarmed tap -> Jump!
    this.jumpOrClimb();
  }

  public firePlayerWeapon(forcedHeadTargetId?: string): boolean {
    if (this.fireCooldown > 0) return false;
    const w = this.equippedWeapon;
    if (w !== 'pistol' && w !== 'rifle') return false;
    if (this.ammo[w] <= 0) {
      this.audio.play('dry');
      this.showSubtitle('WEAPON', 'Empty — scavenge ammo or bite.', 2.0);
      return false;
    }

    this.ammo[w]--;
    this.fireCooldown = w === 'rifle' ? 0.95 : 0.42;
    this.recoilPitch += w === 'rifle' ? 0.055 : 0.032;
    this.weaponRig.triggerFire(this.camera, false);
    this.audio.play(w === 'rifle' ? 'rifle' : 'pistol');

    this.triggerArmedSyncCompanions();

    // Loud gunshot pulls guards within 45m
    const gEnv = this.makeGuardEnv();
    propagateNoise(this.guards, this.playerPos, 45, gEnv);

    this.camera.getWorldPosition(this.tmpVecA);
    this.camera.getWorldDirection(this.tmpDir);

    const maxRange = w === 'rifle' ? 85 : 42;
    let hitGuard: GuardSim | null = null;
    let isHead = false;
    let endPt: THREE.Vector3;

    if (forcedHeadTargetId) {
      hitGuard = this.guards.find((g) => g.id === forcedHeadTargetId && g.alive) ?? null;
      isHead = Boolean(hitGuard);
      endPt = hitGuard
        ? new THREE.Vector3(hitGuard.headPos.x, hitGuard.headPos.y, hitGuard.headPos.z)
        : this.tmpVecA.clone().addScaledVector(this.tmpDir, maxRange);
    } else {
      const targets = this.guards.map((g) => ({
        id: g.id,
        headX: g.headPos.x,
        headY: g.headPos.y,
        headZ: g.headPos.z,
        feetY: this.valley.getGroundY(g.x, g.z) + g.y,
        alive: g.alive,
      }));
      const shot = raycastGuardShot({
        camPos: { x: this.tmpVecA.x, y: this.tmpVecA.y, z: this.tmpVecA.z },
        camDir: { x: this.tmpDir.x, y: this.tmpDir.y, z: this.tmpDir.z },
        maxRange,
        targets,
        boxes: this.valley.boxes,
      });
      if (shot.hit && shot.guardId) {
        hitGuard = this.guards.find((g) => g.id === shot.guardId && g.alive) ?? null;
        isHead = shot.zone === 'head';
      }
      endPt = new THREE.Vector3(shot.hitPoint.x, shot.hitPoint.y, shot.hitPoint.z);
    }

    // Shatter any unbroken window pane intersected near the shot line
    for (const win of this.valley.windows) {
      if (win.kind !== 'window' || win.broken) continue;
      const toW = new THREE.Vector3(win.mid.x - this.tmpVecA.x, win.sillY + 0.5 - this.tmpVecA.y, win.mid.z - this.tmpVecA.z);
      const proj = toW.dot(this.tmpDir);
      if (proj > 0.4 && proj < maxRange) {
        const perp = toW.clone().addScaledVector(this.tmpDir, -proj).length();
        if (perp < win.width * 0.5) {
          win.broken = true;
          const gm = this.valley.windowMeshes.get(win.id);
          if (gm) gm.visible = false;
        }
      }
    }

    this.spawnTracer(this.tmpVecA.clone().addScaledVector(this.tmpDir, 0.45), endPt);

    if (hitGuard) {
      // Exact head sphere = instant lethal headshot; torso hit wounds & staggers (NO vague insta-kill!)
      const dmg = isHead ? 99 : w === 'rifle' ? 1.6 : 1.0;
      const killed = hitGuard.hurt(dmg, this.playerPos, isHead);
      this.audio.play(isHead ? 'headshot' : 'hit', hitGuard);
      if (killed) {
        this.markGuardDownVisual(hitGuard);
        const bonus = isHead ? 15 : 8;
        campaignStore.addSupply(bonus);
        if (isHead) this.showSubtitle('HEADSHOT', `Exact kill (+${bonus} Supply).`, 2.0);
        this.checkVictory();
      } else {
        this.showSubtitle('WOUNDED', `${hitGuard.def.name} staggered — aim for the head!`, 1.8);
      }
    }
    return true;
  }

  private triggerArmedSyncCompanions(): void {
    const cEnv = this.makeCompEnv();
    for (const c of this.companions) {
      if (c.job === 'sync_ready') {
        c.executeSyncStrike(cEnv);
      }
    }
  }

  private setMainsPower(on: boolean): void {
    this.mainsPower = on;
    for (const lo of this.valley.lightObjects) {
      if (lo.sim.mains) {
        lo.sim.on = on;
        lo.light.visible = on;
        if (lo.bulb) lo.bulb.emissiveIntensity = on ? 3.2 : 0.0;
      }
    }
    this.valley.searchlight.visible = on;
    if (!on) {
      triggerBlackout(this.guards, this.playerPos, 42, 16);
      this.audio.play('powerdown');
      campaignStore.addSupply(20);
      this.showSubtitle('SABOTAGE', 'Power cut! Floodlights dead (+20 Supply).', 3.6);
    }
  }

  private completeZoneVictory(): void {
    this.radioCaptured = true;
    this.audio.cue('win');
    this.mode = 'victory';
    const { nextZone, reward } = campaignStore.markZoneCaptured(this.zoneId);
    this.syncProgressionFromStore();
    this.showSubtitle('CAPTURED', `${this.valley.zoneTitle} secured (+${reward} Supply).`, 4.8);
    this.callbacks.onOutcome(true, {
      guardsDown: this.guards.filter((g) => !g.alive).length,
      pulled: this.pulledTotal,
      elapsed: this.timeSec,
      zoneId: this.zoneId,
      nextZoneId: nextZone?.id ?? null,
      reward,
    });
  }

  private interactWithGear(gear: WorldGear): void {
    if (gear.kind === 'camp_station') {
      this.callbacks.onOpenGearSheet();
      return;
    }
    if (gear.used) return;
    gear.used = true;
    if (gear.beacon) gear.beacon.visible = false;

    if (gear.kind === 'ammo') {
      this.ammo.pistol += 3;
      if (gear.mesh) gear.mesh.visible = false;
      this.audio.play('loot');
      this.showSubtitle('SCAVENGE', '+3 Pistol rounds.', 2.4);
    } else if (gear.kind === 'stone_pickup') {
      this.unlockedStone = true;
      campaignStore.unlockSkillFree('stone');
      this.ammo.stone += 6;
      this.setTool('stone');
      if (gear.mesh) gear.mesh.visible = false;
      this.audio.play('loot');
      this.showSubtitle('UNLOCKED', 'Stone Lure — throw stones to pull patrols!', 3.2);
    } else if (gear.kind === 'pistol_pickup') {
      this.unlockedPistol = true;
      campaignStore.unlockSkillFree('pistol');
      this.ammo.pistol += 4;
      this.setWeapon('pistol');
      if (gear.mesh) gear.mesh.visible = false;
      this.audio.play('loot');
      this.showSubtitle('ARMORY', 'Service Pistol unlocked (4 rounds). Aim for the head.', 3.4);
    } else if (gear.kind === 'c4_pickup') {
      this.unlockedC4 = true;
      campaignStore.unlockSkillFree('c4');
      this.ammo.c4 += 2;
      this.setTool('c4');
      if (gear.mesh) gear.mesh.visible = false;
      this.audio.play('loot');
      this.showSubtitle('DEMOLITION', 'C4 Breaching Charges unlocked (+2)!', 3.2);
    } else if (gear.kind === 'rifle_pickup') {
      this.unlockedRifle = true;
      campaignStore.unlockSkillFree('rifle');
      this.ammo.rifle += 4;
      this.setWeapon('rifle');
      if (gear.mesh) gear.mesh.visible = false;
      this.audio.play('loot');
      this.showSubtitle('ARMORY', '7.62mm Carbine Rifle unlocked (4 rounds).', 3.2);
    } else if (gear.kind === 'hero_rescue' && gear.rescueHero) {
      const heroName = HERO_ROLE_STATS[gear.rescueHero].name;
      this.recruitRescuedCompanion(gear.rescueHero, gear.pos);
      campaignStore.addSupply(25);
      this.audio.play('gate', gear.pos);
      this.showSubtitle('PACK RECRUIT', `${heroName} freed and joined your pack! (+25 Supply)`, 3.6);
    } else if (gear.kind === 'generator') {
      this.setMainsPower(false);
    } else if (gear.kind === 'alarm') {
      this.alarmDisabled = true;
      campaignStore.addSupply(15);
      this.audio.play('click');
      this.showSubtitle('SABOTAGE', 'Alarm cut — rally range halved (+15 Supply).', 3.0);
    } else if (gear.kind === 'car_alarm') {
      this.audio.play('horn', gear.pos);
      const pulled = triggerRally(this.guards, gear.pos, 32, 1, this.makeGuardEnv());
      this.pulledTotal += pulled.length;
      this.showSubtitle('DISTRACTION', `Car alarm blaring — ${pulled.length} guards pulled off post!`, 3.4);
    } else if (gear.kind === 'cage') {
      this.audio.play('gate', gear.pos);
      const pulled = triggerRally(this.guards, gear.pos, 26, 2, this.makeGuardEnv());
      this.pulledTotal += pulled.length;
      this.showSubtitle('BREACH', 'Feral cage popped — chaos in the yard!', 3.2);
    } else if (gear.kind === 'radio') {
      this.completeZoneVictory();
    }
  }

  private findBiteCandidate(): GuardSim | null {
    const eyeY = this.eyeYCur;
    for (const g of this.guards) {
      if (!g.alive) continue;
      const los = hasLOS(this.playerPos, eyeY, g, g.y + 1.4, this.valley.boxes, this.valley.rooms);
      if (canStartBite(this.playerPos, g, los)) return g;
    }
    return null;
  }

  private findNearestGear(): WorldGear | null {
    let best: WorldGear | null = null;
    let bestD = 2.6;
    for (const g of this.valley.gear) {
      if (g.used && g.kind !== 'camp_station') continue;
      const d = dist2(this.playerPos, g.pos);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  private findBestAimTarget(cls: HeroClassId): OrderTarget | null {
    // Prefer guard near crosshair, then nearest destructible gear/door in front of camera
    this.camera.getWorldPosition(this.tmpVecA);
    this.camera.getWorldDirection(this.tmpDir);

    let bestScore = -1e9;
    let best: OrderTarget | null = null;

    for (const g of this.guards) {
      if (!g.alive || g.def.role === 'tower') continue;
      const dx = g.x - this.tmpVecA.x;
      const dz = g.z - this.tmpVecA.z;
      const d = Math.hypot(dx, dz);
      if (d > 48) continue;
      const dot = (dx * this.tmpDir.x + dz * this.tmpDir.z) / (d || 1);
      const score = dot * 12 - d * 0.08;
      if (score > bestScore && dot > 0.35) {
        bestScore = score;
        best = {
          kind: 'guard',
          id: g.id,
          label: g.def.name,
          pos: { x: g.x, z: g.z },
          syncMode: g.state === 'patrol' && cls !== 'kamikaze' && cls !== 'brute',
        };
      }
    }

    for (const gear of this.valley.gear) {
      if (gear.used || gear.kind === 'camp_station' || gear.kind === 'ammo') continue;
      const dx = gear.pos.x - this.tmpVecA.x;
      const dz = gear.pos.z - this.tmpVecA.z;
      const d = Math.hypot(dx, dz);
      if (d > 45) continue;
      const dot = (dx * this.tmpDir.x + dz * this.tmpDir.z) / (d || 1);
      const score = dot * 11 - d * 0.08 + (cls === 'skittish' ? 2.2 : 0);
      if (score > bestScore && dot > 0.25) {
        bestScore = score;
        best = {
          kind: 'gear',
          id: gear.id,
          label: gear.label,
          pos: gear.pos,
          culvertEntry: cls === 'crawler' && gear.pos.z < 14 ? this.valley.culvertEntry : undefined,
        };
      }
    }

    for (const door of this.valley.doors) {
      if (door.broken || door.open) continue;
      const dx = door.mid.x - this.tmpVecA.x;
      const dz = door.mid.z - this.tmpVecA.z;
      const d = Math.hypot(dx, dz);
      if (d > 45) continue;
      const dot = (dx * this.tmpDir.x + dz * this.tmpDir.z) / (d || 1);
      const bonus = cls === 'brute' || cls === 'kamikaze' ? 2.8 : 0;
      const score = dot * 11 - d * 0.08 + bonus;
      if (score > bestScore && dot > 0.25) {
        bestScore = score;
        best = { kind: 'door', id: door.id, label: door.id.replace('_', ' ').toUpperCase(), pos: door.mid };
      }
    }

    return best;
  }

  private updateCraneMarker(): void {
    if (!this.craneTarget) {
      this.craneMarker.visible = false;
      return;
    }
    const p = this.craneTarget.pos;
    this.craneMarker.visible = true;
    this.craneMarker.position.set(p.x, this.valley.getGroundY(p.x, p.z) + 0.14, p.z);
  }

  private markGuardDownVisual(g: GuardSim): void {
    const rig = this.guardRigs.get(g.id);
    if (rig) {
      rig.setAlive(false);
      rig.restart('die_back', 0.1, 1.0);
    }
  }

  private checkVictory(): void {
    if (this.mode !== 'play') return;
    if (this.guards.every((g) => !g.alive)) {
      this.completeZoneVictory();
    }
  }

  private makeGuardEnv(): GuardEnv {
    return {
      boxes: this.valley.boxes,
      doors: this.valley.doors,
      rooms: this.valley.rooms,
      bounds: this.valley.bounds,
      mood: this.mood,
      alarmDisabled: this.alarmDisabled,
      timeSec: this.timeSec,
      allGuards: this.guards,
      bodies: this.guards
        .filter((g) => !g.alive)
        .map((g) => ({ id: g.id, x: g.x, z: g.z, seen: false })),
    };
  }

  private makeCompEnv(): CompanionEnv {
    return {
      boxes: this.valley.boxes,
      doors: this.valley.doors,
      bounds: this.valley.bounds,
      guards: this.guards,
      onRally: (comp, pos, radius) => {
        const pulled = triggerRally(this.guards, pos, radius, comp.slot, this.makeGuardEnv());
        this.pulledTotal += pulled.length;
        if (pulled.length > 0) {
          this.audio.play('alarm', pos);
          this.showSubtitle('RADIO', `Contact! ${pulled.length} guards pulled to ${comp.stats.name}!`, 3.2);
        }
      },
      onGearTripped: (_comp, gearId) => {
        const gear = this.valley.gear.find((g) => g.id === gearId);
        if (gear && !gear.used) this.interactWithGear(gear);
      },
      onDoorSmashed: (_comp, door: DoorSim) => {
        this.audio.play('gate', door.mid);
        const m = this.valley.doorMeshes.get(door.id);
        if (m) m.rotation.x = Math.PI * 0.48;
      },
      onBlast: (_comp, pos, radius, dmg) => {
        this.audio.play('boom', pos);
        for (const g of this.guards) {
          if (!g.alive) continue;
          const d = dist2(g, pos);
          if (d <= radius) {
            const dead = g.hurt(dmg * (1 - (d / radius) * 0.4), pos, true);
            if (dead) this.markGuardDownVisual(g);
          }
        }
        this.checkVictory();
      },
      onSyncStrike: (comp, guard) => {
        this.audio.play('bite', guard);
        this.markGuardDownVisual(guard);
        this.showSubtitle(comp.stats.name, 'Synced.', 2.0);
        this.checkVictory();
      },
      onCallout: (comp, msg) => {
        this.showSubtitle(comp.stats.name, msg, 3.0);
      },
    };
  }

  private spawnTracer(a: THREE.Vector3, b: THREE.Vector3): void {
    const t = this.tracers.find((x) => x.life <= 0) ?? this.tracers[0];
    t.line.geometry.setFromPoints([a, b]);
    t.line.visible = true;
    t.life = 0.08;
  }

  public showSubtitle(speaker: string, text: string, sec = 3.0): void {
    this.subtitleSpeaker = speaker;
    this.subtitle = text;
    this.subtitleTimer = sec;
  }

  // Co-Op Partner Support (PurrNet Cheetah 2P)
  public setCoopHUDInfo(info: CoopHUDInfo | undefined): void {
    this.coopHud = info;
  }

  public updatePartnerState(p: { x: number; y: number; z: number; yaw: number; connected: boolean }): void {
    if (!this.partnerRig && p.connected) {
      this.partnerRig = new CharacterRig(this.assets, 'zsoldier', { showInk: true, eyeColor: 0x8dbbdc });
      this.scene.add(this.partnerRig.root);
    }
    if (this.partnerRig) {
      this.partnerRig.root.visible = p.connected;
      this.partnerRig.setTransform(p.x, this.valley.getGroundY(p.x, p.z), p.z, p.yaw, 0.05, true);
    }
  }

  public getLocalPose(): { x: number; y: number; z: number; yaw: number; crouching: boolean; sprinting: boolean } {
    return {
      x: this.playerPos.x,
      y: this.valley.getGroundY(this.playerPos.x, this.playerPos.z),
      z: this.playerPos.z,
      yaw: this.playerYaw,
      crouching: this.stance === 'crouch' || this.stance === 'prone',
      sprinting: this.playerSpeed > 4.2,
    };
  }

  public update(dtRaw: number, input: InputState): void {
    const dt = Math.min(dtRaw, 0.05);
    this.timeSec += dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    this.recoilPitch = Math.max(0, this.recoilPitch - dt * 0.25);
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitle = '';
    }

    // Animate campfire flames & searchlight sweep
    const flicker = 0.85 + Math.sin(this.timeSec * 14) * 0.1 + Math.sin(this.timeSec * 23) * 0.06;
    this.valley.campfireLight.intensity = 20 * flicker;
    this.valley.campfireFlames.forEach((f, i) => {
      f.scale.set(0.92 + Math.sin(this.timeSec * 11 + i) * 0.12, 0.9 + Math.sin(this.timeSec * 16 + i * 2) * 0.22, 1);
    });
    if (this.mainsPower) {
      this.valley.searchlightTarget.position.set(
        6 + Math.sin(this.timeSec * 0.35) * 16,
        0,
        18 + Math.cos(this.timeSec * 0.28) * 10
      );
    }

    // Tracers & Acoustic Pulse expanding ring
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) t.line.visible = false;
    }
    if (this.pulseCooldown > 0) this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    if (this.pulseTimer > 0) {
      this.pulseTimer -= dt;
      const p = 1 - Math.max(0, this.pulseTimer) / 3.0;
      const scale = 1 + p * 32;
      this.pulseRing.scale.set(scale, scale, 1);
      (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.55;
      if (this.pulseTimer <= 0) this.pulseRing.visible = false;
    }

    // Tick planted C4 fuses
    for (let i = this.plantedC4s.length - 1; i >= 0; i--) {
      const c4 = this.plantedC4s[i];
      c4.fuse -= dt;
      if (c4.fuse <= 0) {
        this.plantedC4s.splice(i, 1);
        this.detonateC4(c4);
      }
    }

    // Title camera: moody slow drift framing current zone
    if (this.mode === 'title') {
      const sway = Math.sin(this.timeSec * 0.18) * 1.4;
      const [tx, ty, tz] = this.valley.titleCamPos;
      const [lx, ly, lz] = this.valley.titleCamLook;
      const camX = tx + sway;
      const camY = this.valley.getGroundY(camX, tz) + ty;
      this.camera.position.set(camX, camY, tz);
      this.camera.lookAt(lx, ly, lz);
      this.weaponRig.update(dt, {
        adsActive: false,
        moveSpeed: 0,
        lookDeltaX: 0,
        lookDeltaY: 0,
        leanRollRad: 0,
        visible: false,
        groundY: 0,
      });
      this.skyDome?.position.copy(this.camera.position);
      for (const r of this.guardRigs.values()) r.update(dt);
      for (const r of this.compRigs.values()) r.update(dt);
      this.audio.tick(dt, 'calm', { x: camX, z: tz, yawRad: this.valley.playerStartYaw });
      return;
    }

    // Victory orbit (smooth jitter-free)
    if (this.mode === 'victory') {
      this.orbitAngle += dt * 0.25;
      const r = 24;
      const cx = Math.sin(this.orbitAngle) * r;
      const cz = Math.cos(this.orbitAngle) * r;
      this.camera.position.set(cx, 12.5, cz);
      this.camera.lookAt(0, 1.6, 0);
      this.weaponRig.group.visible = false;
      this.skyDome?.position.copy(this.camera.position);
      for (const rig of this.guardRigs.values()) rig.update(dt);
      for (const rig of this.compRigs.values()) rig.update(dt);
      this.emitHud();
      return;
    }

    if (this.mode === 'paused' || this.mode === 'defeat') {
      this.audio.tick(dt, 'none', { x: this.playerPos.x, z: this.playerPos.z, yawRad: this.playerYaw });
      return;
    }

    // Camera look (mouse drag / pointer lock / right thumb)
    const sens = this.adsActive ? 0.0022 : 0.0042;
    this.lastLookDx = input.cameraDeltaX;
    this.lastLookDy = input.cameraDeltaY;
    if (!this.biteState.active && this.mode === 'play') {
      this.playerYaw -= input.cameraDeltaX * sens;
      this.playerPitch = clamp(this.playerPitch - input.cameraDeltaY * sens, -1.05, 1.05);
    } else if (this.mode === 'crane_hold' && this.craneSlot) {
      this.playerYaw -= input.cameraDeltaX * 0.0025;
      const comp = this.companions.find((c) => c.slot === this.craneSlot);
      if (comp) {
        this.craneTarget = this.findBestAimTarget(comp.cls);
        this.updateCraneMarker();
      }
    }

    // Player vitals & committed 1.4s neck-bite update
    tickPlayerVitals(this.vitals, dt);
    if (this.biteState.active) {
      const bRes = tickBite(this.biteState, dt);
      const tgtGuard = this.guards.find((g) => g.id === (this.biteState.targetId ?? bRes.targetId));
      if (tgtGuard && tgtGuard.alive) {
        this.playerYaw = yawToRad(this.playerPos, tgtGuard);
        tgtGuard.stagger = Math.max(tgtGuard.stagger, 0.25);
        tgtGuard.windupTimer = 0;
        tgtGuard.speed = 0;
        tgtGuard.animState = 'hurt';
      }
      this.weaponRig.setBiteProgress(bRes.progress);
      if (bRes.finished && bRes.targetId) {
        const g = this.guards.find((x) => x.id === bRes.targetId);
        if (g && g.alive) {
          g.hurt(99, this.playerPos, true);
          this.markGuardDownVisual(g);
          this.ammo.pistol += 1;
          campaignStore.addSupply(10);
          this.showSubtitle('TAKEDOWN', 'Silent kill (+1 round, +10 Supply).', 2.2);
          this.checkVictory();
        }
        this.weaponRig.setBiteProgress(0);
      }
    } else {
      this.weaponRig.setBiteProgress(0);
    }

    // Smooth Window Climb-Through / Cover Vault Mantle OR Standard Movement + Jump Physics
    if (this.mantle.active) {
      this.mantle.elapsed += dt;
      const t = clamp(this.mantle.elapsed / this.mantle.duration);
      const ease = t * t * (3 - 2 * t);
      this.playerPos.x = lerp(this.mantle.from.x, this.mantle.to.x, ease);
      this.playerPos.z = lerp(this.mantle.from.z, this.mantle.to.z, ease);
      this.playerJumpY = Math.sin(t * Math.PI) * this.mantle.peakY;
      this.playerSpeed = 3.2;
      if (t >= 1) {
        this.mantle.active = false;
        this.playerJumpY = 0;
        this.playerVy = 0;
        this.grounded = true;
        resolveCircleBoxes(this.playerPos, 0.34, this.valley.boxes, this.valley.bounds, 0);
      }
    } else if (this.mode === 'play' && !this.biteState.active && this.vitals.staggerTimer <= 0 && !this.vitals.down) {
      // Vertical jump integration
      if (!this.grounded || this.playerVy !== 0) {
        this.playerVy -= GRAVITY * dt;
        this.playerJumpY += this.playerVy * dt;
        if (this.playerJumpY <= 0) {
          this.playerJumpY = 0;
          this.playerVy = 0;
          this.grounded = true;
          this.audio.play('sneak', this.playerPos);
        }
      }

      const maxSpd =
        this.stance === 'prone'
          ? 1.8
          : this.stance === 'crouch'
            ? input.sprintHeld ? 3.5 : 2.6
            : input.sprintHeld ? 5.6 : 3.9;
      const mag = Math.hypot(input.moveX, input.moveY);
      if (mag > 0.05) {
        const nx = input.moveX / Math.max(1, mag);
        const ny = input.moveY / Math.max(1, mag);
        const sinY = Math.sin(this.playerYaw);
        const cosY = Math.cos(this.playerYaw);
        const vx = (sinY * ny - cosY * nx) * maxSpd;
        const vz = (cosY * ny + sinY * nx) * maxSpd;
        this.playerPos.x += vx * dt;
        this.playerPos.z += vz * dt;
        const gyMove = this.valley.getGroundY(this.playerPos.x, this.playerPos.z);
        resolveCircleBoxes(this.playerPos, 0.34, this.valley.boxes, this.valley.bounds, gyMove + this.playerJumpY);
        this.playerSpeed = Math.hypot(vx, vz);

        if (this.grounded) {
          this.stepTimer -= dt;
          if (this.stepTimer <= 0) {
            this.stepTimer = this.stance === 'stand' ? (input.sprintHeld ? 0.34 : 0.48) : 0.65;
            this.audio.play(this.stance === 'stand' ? 'step' : 'sneak', this.playerPos);
            if (this.stance === 'stand' && input.sprintHeld) {
              const quiet = campaignStore.getState().unlockedSkills.silent_step;
              propagateNoise(this.guards, this.playerPos, quiet ? 5 : 9, this.makeGuardEnv());
            }
          }
        }
      } else {
        this.playerSpeed = 0;
      }
    } else {
      this.playerSpeed = 0;
    }

    // Eye height + Auto Cover-Lean
    const gy = this.valley.getGroundY(this.playerPos.x, this.playerPos.z);
    const targetEye = this.stance === 'prone' ? 0.56 : this.stance === 'crouch' ? 1.05 : 1.62;
    this.eyeYCur = lerp(this.eyeYCur, targetEye, 1 - Math.exp(-12 * dt));

    this.leanState = computeCoverLean(
      this.playerPos,
      this.eyeYCur + this.playerJumpY,
      this.playerYaw,
      this.stance,
      this.adsActive && this.grounded && !this.mantle.active,
      this.valley.boxes
    );
    const lk = 1 - Math.exp(-12 * dt);
    this.smoothLean.x = lerp(this.smoothLean.x, this.leanState.offsetX, lk);
    this.smoothLean.y = lerp(this.smoothLean.y, this.leanState.offsetY, lk);
    this.smoothLean.z = lerp(this.smoothLean.z, this.leanState.offsetZ, lk);
    this.smoothLean.roll = lerp(this.smoothLean.roll, this.leanState.rollRad, lk);

    // Update camera transform
    if (this.mode === 'crane_hold' && this.craneSlot) {
      const comp = this.companions.find((c) => c.slot === this.craneSlot);
      const focus = this.craneTarget?.pos ?? comp ?? this.playerPos;
      this.craneCamPos.lerp(new THREE.Vector3(focus.x + 2, 13.5, focus.z + 11), 1 - Math.exp(-6 * dt));
      this.craneCamLook.lerp(new THREE.Vector3(focus.x, 1.0, focus.z), 1 - Math.exp(-8 * dt));
      this.camera.position.copy(this.craneCamPos);
      this.camera.lookAt(this.craneCamLook);
    } else {
      const bitePush = this.biteState.active ? 0.32 : 0;
      const biteRoll = this.biteState.active ? Math.sin(this.timeSec * 18) * 0.045 : 0;
      const mantleRoll = this.mantle.active ? Math.sin((this.mantle.elapsed / this.mantle.duration) * Math.PI) * 0.08 : 0;
      this.camera.position.set(
        this.playerPos.x + this.smoothLean.x + Math.sin(this.playerYaw) * bitePush,
        gy + this.playerJumpY + this.eyeYCur + this.smoothLean.y,
        this.playerPos.z + this.smoothLean.z + Math.cos(this.playerYaw) * bitePush
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.playerYaw + Math.PI;
      this.camera.rotation.x = this.playerPitch + this.recoilPitch;
      this.camera.rotation.z = this.smoothLean.roll + biteRoll + mantleRoll;
      const targetFov = this.biteState.active
        ? 50
        : this.adsActive
          ? (this.equippedWeapon === 'rifle' ? 38 : 48)
          : 62;
      this.camera.fov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-14 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.skyDome?.position.copy(this.camera.position);

    // Update FP weapon rig + Instinct-gated exact-headshot ADS Auto-Fire
    this.weaponRig.update(dt, {
      adsActive: this.adsActive && this.mode === 'play',
      moveSpeed: this.playerSpeed,
      lookDeltaX: this.lastLookDx,
      lookDeltaY: this.lastLookDy,
      leanRollRad: this.smoothLean.roll,
      visible: this.mode === 'play' && !this.mantle.active,
      groundY: gy,
    });

    if (this.mode === 'play' && this.adsActive && (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle')) {
      this.camera.getWorldPosition(this.tmpVecA);
      this.camera.getWorldDirection(this.tmpDir);
      const targets = this.guards.map((g) => ({
        id: g.id,
        headX: g.headPos.x,
        headY: g.headPos.y,
        headZ: g.headPos.z,
        alive: g.alive,
      }));
      const evalRes = evaluateAdsHeadLock({
        adsActive: true,
        instinctUnlocked: this.instinctUnlocked,
        ammo: this.ammo[this.equippedWeapon],
        fireCooldown: this.fireCooldown,
        maxRange: this.equippedWeapon === 'rifle' ? 80 : 40,
        camPos: { x: this.tmpVecA.x, y: this.tmpVecA.y, z: this.tmpVecA.z },
        camDir: { x: this.tmpDir.x, y: this.tmpDir.y, z: this.tmpDir.z },
        targets,
        boxes: this.valley.boxes,
        prevLockId: this.headLockId,
        prevLockTimer: this.headLockTimer,
        dt,
      });
      this.headLockId = evalRes.nextLockId;
      this.headLockTimer = evalRes.nextLockTimer;
      this.headLockProgress = evalRes.result.progress;
      if (evalRes.result.autoFire && evalRes.result.lockedTargetId) {
        this.firePlayerWeapon(evalRes.result.lockedTargetId);
      }
    } else {
      this.headLockId = null;
      this.headLockTimer = 0;
      this.headLockProgress = 0;
    }

    // Light-level stealth evaluation
    this.shineTick -= dt;
    if (this.shineTick <= 0) {
      this.shineTick = 0.16;
      this.shine = computeLightLevel(
        this.playerPos,
        this.eyeYCur * 0.7,
        this.valley.lights,
        this.valley.boxes,
        this.valley.rooms,
        this.mood
      );
    }

    // Update companions
    const nearDanger = this.guards.some((g) => g.alive && dist2(g, this.playerPos) < 15 && this.stance !== 'stand');
    const cEnv = this.makeCompEnv();
    for (const c of this.companions) {
      c.update(dt, this.playerPos, this.playerYaw, nearDanger, cEnv);
      const rig = this.compRigs.get(c.slot);
      if (rig) {
        rig.setTransform(c.x, this.valley.getGroundY(c.x, c.z), c.z, c.yawRad, dt);
        rig.setPulseHighlight(c.pulseHighlightTimer > 0 ? Math.min(1, c.pulseHighlightTimer) : 0, false);
        if (!c.alive) {
          rig.setAlive(false);
          rig.play('z_die', 0.15);
        } else if (c.animState === 'run') {
          rig.loco('z_run', c.speed);
        } else if (c.animState === 'walk') {
          rig.loco(c.cls === 'crawler' ? 'crawl' : c.cls === 'skittish' ? 'sneak' : 'z_walk3', c.speed);
        } else if (c.animState === 'attack') {
          rig.play(c.cls === 'crawler' ? 'crawl_bite' : 'z_attack', 0.1);
        } else if (c.animState === 'use') {
          rig.play('use', 0.2);
        } else {
          rig.play(c.cls === 'crawler' ? 'crawl_idle' : c.cls === 'skittish' ? 'sneak_idle' : 'z_idle', 0.25);
        }
        rig.update(dt);
      }
    }

    // Update guards
    const gEnv = this.makeGuardEnv();
    const playerPerc = {
      x: this.playerPos.x,
      z: this.playerPos.z,
      eyeY: this.eyeYCur + this.smoothLean.y,
      stance: this.stance,
      speed: this.playerSpeed,
      shine: this.shine,
      down: this.vitals.down,
      inCoverHidden: this.leanState.nearCover && !this.leanState.coverExposed,
    };
    const compViews = this.companions.map((c) => ({
      id: `${c.slot}`,
      x: c.x,
      z: c.z,
      alive: c.alive,
      quiet: c.quiet,
      tauntRange: c.tauntRange,
      hp: c.hp,
      onHurt: (dmg: number, attackerId: string) => c.hurt(dmg, attackerId),
    }));

    const gCb = {
      onFireAtPlayer: (guard: GuardSim, hitChance: number) => {
        this.audio.play('shot', guard);
        this.spawnTracer(
          this.tmpVecA.set(guard.x, guard.headPos.y - 0.15, guard.z),
          this.tmpVecB.set(this.playerPos.x, this.eyeYCur - 0.2, this.playerPos.z)
        );
        if (Math.random() <= hitChance) {
          this.handlePlayerDamaged(guard, 1, 0.22);
        }
      },
      onButtPlayer: (guard: GuardSim) => {
        this.audio.play('butt', guard);
        this.handlePlayerDamaged(guard, 1, 0.72);
      },
      onFireAtCompanion: (guard: GuardSim, comp: typeof compViews[number], dmg: number) => {
        this.audio.play('shot', guard);
        this.spawnTracer(
          this.tmpVecA.set(guard.x, guard.headPos.y - 0.15, guard.z),
          this.tmpVecB.set(comp.x, 1.2, comp.z)
        );
        comp.onHurt(dmg, guard.id);
      },
      onBlindShot: (guard: GuardSim, targetPos: V2) => {
        this.audio.play('shot', guard);
        this.spawnTracer(
          this.tmpVecA.set(guard.x, guard.headPos.y - 0.15, guard.z),
          this.tmpVecB.set(targetPos.x, 1.2, targetPos.z)
        );
      },
      onAlertShout: (guard: GuardSim, msg: string) => {
        this.audio.play('notice', guard);
        this.showSubtitle(guard.def.name, msg, 2.5);
      },
    };

    let wantMood: ScoreMood = 'calm';
    for (const g of this.guards) {
      g.update(dt, playerPerc, compViews, gEnv, gCb);
      if (g.alive) {
        if (g.state === 'fight') wantMood = 'fight';
        else if ((g.state === 'sus' || g.state === 'search') && wantMood !== 'fight') wantMood = 'sus';
      }
      const rig = this.guardRigs.get(g.id);
      if (rig) {
        const yOff = this.valley.getGroundY(g.x, g.z) + g.y;
        rig.setTransform(g.x, yOff, g.z, g.facingYaw, dt);
        rig.setPulseHighlight(g.pulseHighlightTimer > 0 ? Math.min(1, g.pulseHighlightTimer) : 0, true);
        if (!g.alive) {
          rig.setAlive(false);
        } else if (this.biteState.active && this.biteState.targetId === g.id) {
          rig.play('cower', 0.12);
        } else if (g.animState === 'run') {
          rig.loco('g_run', g.speed);
        } else if (g.animState === 'walk') {
          rig.loco('g_walk', g.speed);
        } else if (g.animState === 'butt') {
          rig.play('g_butt', 0.08);
        } else if (g.animState === 'shoot') {
          rig.play('g_shoot', 0.06);
        } else if (g.animState === 'aim') {
          rig.play('g_aim', 0.14);
        } else {
          rig.play('g_idle', 0.25);
        }
        rig.update(dt);
      }
    }

    this.audio.tick(dt, wantMood, { x: this.playerPos.x, z: this.playerPos.z, yawRad: this.playerYaw });

    this.hudTick -= dt;
    if (this.hudTick <= 0) {
      this.hudTick = 0.06;
      this.emitHud();
    }
  }

  private handlePlayerDamaged(guard: GuardSim, dmgHits: number, staggerSec: number): void {
    this.hurtFlash = 1.0;
    if (this.biteState.active && guard.id !== this.biteState.targetId && interruptBiteOnHit(this.biteState)) {
      this.showSubtitle('INTERRUPTED', `${guard.def.name} knocked you off the bite!`, 2.4);
    }
    const down = applyPlayerHit(this.vitals, dmgHits, staggerSec);
    if (down && this.mode === 'play') {
      this.mode = 'defeat';
      this.callbacks.onOutcome(false, {
        guardsDown: this.guards.filter((g) => !g.alive).length,
        pulled: this.pulledTotal,
        elapsed: this.timeSec,
        zoneId: this.zoneId,
        nextZoneId: null,
        reward: 0,
      });
      this.emitHud();
    }
  }

  public getHudState(): ValleyHUDState {
    const biteCand = this.findBiteCandidate();
    const nearWin = this.findClimbPortal('window');
    const nearGear = this.findNearestGear();
    const nearVault = this.findClimbPortal('vault');
    const syncArmed = this.companions.some((c) => c.job === 'sync_ready' && c.syncArmed);

    let actLabel = 'JUMP';
    let actEnabled = this.grounded;
    let actKind: ValleyHUDState['actKind'] = 'jump';
    if (this.adsActive && (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle')) {
      actLabel = this.ammo[this.equippedWeapon] > 0 ? 'FIRE' : 'EMPTY';
      actEnabled = this.ammo[this.equippedWeapon] > 0;
      actKind = 'fire';
    } else if (biteCand) {
      actLabel = syncArmed ? 'SYNC BITE' : 'BITE';
      actEnabled = true;
      actKind = syncArmed ? 'sync_bite' : 'bite';
    } else if (nearWin) {
      actLabel = 'CLIMB';
      actEnabled = true;
      actKind = 'climb';
    } else if (nearGear) {
      actLabel = nearGear.label;
      actEnabled = true;
      actKind = 'interact';
    } else if (nearVault) {
      actLabel = 'VAULT';
      actEnabled = true;
      actKind = 'climb';
    } else if (this.equippedTool === 'stone') {
      actLabel = this.ammo.stone > 0 ? 'THROW' : 'EMPTY';
      actEnabled = this.ammo.stone > 0;
      actKind = 'interact';
    } else if (this.equippedTool === 'c4') {
      actLabel = this.ammo.c4 > 0 ? 'PLANT C4' : 'EMPTY';
      actEnabled = this.ammo.c4 > 0;
      actKind = 'interact';
    } else if (this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle') {
      actLabel = this.ammo[this.equippedWeapon] > 0 ? 'FIRE' : 'EMPTY';
      actEnabled = this.ammo[this.equippedWeapon] > 0;
      actKind = 'fire';
    } else if (this.equippedWeapon === 'hatchet') {
      actLabel = 'SLASH';
      actEnabled = true;
      actKind = 'fire';
    }

    let maxSusp = 0;
    let alertGuard: GuardSim | null = null;
    for (const g of this.guards) {
      if (!g.alive) continue;
      if (g.state === 'fight' && maxSusp < 1) {
        maxSusp = 1;
        alertGuard = g;
      } else if (g.suspicion > maxSusp) {
        maxSusp = g.suspicion;
        alertGuard = g;
      }
    }
    const alertVisible = maxSusp > 0.18 && alertGuard !== null;
    const alertYawRelRad = alertGuard ? angleDiffRad(this.playerYaw, yawToRad(this.playerPos, alertGuard)) : 0;

    const guardsAlive = this.guards.filter((g) => g.alive).length;
    const objective = !this.radioCaptured
      ? this.zoneId === 'escape_pen' && this.playerPos.z > 17
        ? 'Climb out the cell window'
        : this.mainsPower
          ? `${this.valley.zoneTitle} · Cut power or seize radio`
          : `${this.valley.zoneTitle} · Seize Command Radio`
      : `${this.valley.zoneTitle} Secured`;

    const makeCompView = (idx: 0 | 1): CompanionHUDView => {
      const c = this.companions[idx];
      if (!c) {
        return {
          slot: (idx + 1) as 1 | 2,
          cls: 'normie',
          name: 'EMPTY',
          portrait: './a/h/biter.webp',
          hp: 0,
          maxHp: 1,
          rank: 1,
          statusTag: 'LOCK',
          alive: false,
          syncArmed: false,
          x: 0,
          z: 0,
        };
      }
      return {
        slot: c.slot,
        cls: c.cls,
        name: c.stats.name,
        portrait: c.stats.portrait,
        hp: c.hp,
        maxHp: c.maxHp,
        rank: c.rank,
        statusTag: c.statusTag,
        alive: c.alive,
        syncArmed: c.syncArmed,
        x: c.x,
        z: c.z,
      };
    };

    const isArmed = this.equippedWeapon === 'pistol' || this.equippedWeapon === 'rifle';
    return {
      zoneId: this.zoneId,
      zoneTitle: this.valley.zoneTitle,
      mode: this.mode,
      objective,
      supply: campaignStore.getState().supply,
      instinctUnlocked: this.instinctUnlocked,
      hits: this.vitals.hits,
      maxHits: this.vitals.maxHits,
      stance: this.stance,
      grounded: this.grounded,
      shine: this.shine,
      weapon: this.equippedTool,
      ammo: this.ammo[this.equippedTool],
      maxAmmo: 4,
      adsActive: this.adsActive,
      coverNear: this.leanState.nearCover,
      coverLeanActive: this.leanState.active,
      headLockProgress: this.headLockProgress,
      headLocked: this.headLockId !== null,
      biteActive: this.biteState.active,
      biteProgress: this.biteState.active ? clamp(this.biteState.elapsed / this.biteState.duration) : 0,
      pulseActive: this.pulseTimer > 0,
      pulseCooldown: this.pulseCooldown,
      actLabel,
      actEnabled,
      actKind,
      lensLabel: isArmed ? (this.adsActive ? 'HIP' : 'ADS') : this.pulseCooldown > 0 ? `${Math.ceil(this.pulseCooldown)}S` : 'PULSE',
      suspicionMax: clamp(maxSusp),
      alertYawRelRad,
      alertVisible,
      hurtFlash: this.hurtFlash,
      subtitle: this.subtitle,
      subtitleSpeaker: this.subtitleSpeaker,
      companions: [makeCompView(0), makeCompView(1)],
      craneSlot: this.craneSlot,
      craneTargetLabel: this.craneTarget?.label ?? '',
      mood: this.mood,
      mainsPower: this.mainsPower,
      alarmDisabled: this.alarmDisabled,
      radioCaptured: this.radioCaptured,
      guardsAlive,
      guardsTotal: this.guards.length,
      pulledCount: this.pulledTotal,
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYawRad: this.playerYaw,
      worldBounds: this.valley.bounds,
      mapOutlineRects: this.valley.mapOutlineRects,
      coop: this.coopHud,
      radarGuards: this.guards.map((g) => ({
        id: g.id,
        x: g.x,
        z: g.z,
        yaw: g.facingYaw,
        state: g.state,
        pulsed: g.pulseHighlightTimer > 0,
        alive: g.alive,
        role: g.def.role,
      })),
      radarGear: this.valley.gear
        .filter((g) => g.kind !== 'camp_station')
        .map((g) => ({
          id: g.id,
          kind: g.kind,
          label: g.label,
          x: g.pos.x,
          z: g.pos.z,
          used: g.used,
        })),
      radarDoors: this.valley.doors.map((d) => ({
        id: d.id,
        x: d.mid.x,
        z: d.mid.z,
        broken: d.broken,
        open: d.open,
        kind: d.kind,
      })),
      radarWindows: this.valley.windows.map((w) => ({
        id: w.id,
        x: w.mid.x,
        z: w.mid.z,
        kind: w.kind,
        broken: w.broken,
      })),
    };
  }

  public emitHud(): void {
    this.callbacks.onHudUpdate(this.getHudState());
  }

  public resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  public dispose(): void {
    this.weaponRig.dispose();
    for (const r of this.guardRigs.values()) r.dispose();
    for (const r of this.compRigs.values()) r.dispose();
    this.partnerRig?.dispose();
  }
}
