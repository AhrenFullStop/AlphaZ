// Pure HUD projection builders extracted from LevelSession:
// tutorial hints, deployed hero cards, world hero trackers, blueprint pins, and radar snapshot.

import * as THREE from 'three';
import { ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER, getHeroEffectiveStats } from '../../data/classes';
import type {
  BlueprintHeroPinHUD,
  BlueprintOrder,
  DeployedHeroHUD,
  HordeCounts,
  LevelDef,
  MissionPhase,
  RadarBlip,
  RadarSnapshot,
  SaveState,
  WorldHeroTrackerHUD,
} from '../../types';
import type {
  BuildingRuntime,
  HumanEntity,
  ObstacleRuntime,
  ZombieEntity,
} from '../world/RaidWorld';

export interface TutorialHintParams {
  phase: MissionPhase;
  level: LevelDef;
  biteUnlocked: boolean;
  lureUnlocked: boolean;
  infectedDownedCount: number;
  humansBitten: number;
  alarmsRemaining: number;
  alarmTriggered: boolean;
  hasLootedArmoryOnce: boolean;
  lootRemaining: number;
}

export function computeTutorialHint(p: TutorialHintParams): string | null {
  if (p.phase === 'victory' || p.phase === 'defeat') return null;
  if (p.level.objectiveMode === 'escape') {
    if (!p.biteUnlocked) return 'STAY LOW • SLIP OUT OF CELL B';
    if (p.infectedDownedCount === 0) return 'SNEAK UP & BITE [F] — OR HEAD NORTH';
    return 'REACH THE NORTH ESCAPE FENCE';
  }
  if (p.phase === 'captured') {
    return p.lootRemaining > 0
      ? `CAPTURED • ${p.lootRemaining} LOOT LEFT — OR TAP EXTRACT`
      : 'OUTPOST CLEARED • TAP EXTRACT TO BANK LOOT';
  }
  if (p.level.id !== 'r1_s1_oakridge') return null;

  if (p.infectedDownedCount + p.humansBitten === 0) {
    return p.lureUnlocked ? 'LURE [Q] & BITE A CAMPFIRE CIVILIAN' : 'BITE A CAMPFIRE CIVILIAN';
  }
  if (p.alarmsRemaining > 0 && !p.alarmTriggered) {
    return 'CUT THE RED ALARM POST';
  }
  if (!p.hasLootedArmoryOnce) {
    return 'LOOT WATCH HOUSE RECON STASH';
  }
  return 'CLEAR REMAINING DEFENDERS';
}

export function buildDeployedHeroHUD(
  zombies: readonly ZombieEntity[],
  deployedSquad: HordeCounts,
  save: SaveState
): DeployedHeroHUD[] {
  if (zombies.length > 0) {
    return zombies
      .filter((z) => !z.convertedInRaid)
      .map((z) => ({
        id: z.zClass,
        callsign: z.callsign,
        hp: Math.max(0, Math.ceil(z.hp)),
        maxHp: Math.max(1, Math.ceil(z.maxHp)),
        hunger: Math.round(z.hunger),
        mood: z.mood,
        alive: z.alive,
        state: !z.alive ? 'KO' : z.fleeTimer > 0 ? 'FLEE' : z.active ? 'ACTIVE' : 'STAGED',
        slot: z.goCode === 'B' ? 'B' : 'A',
      }));
  }
  const list: DeployedHeroHUD[] = [];
  let idx = 0;
  for (const cls of ZOMBIE_CLASS_ORDER) {
    if ((deployedSquad[cls] ?? 0) <= 0) continue;
    const hero = save.heroes?.[cls];
    const spec = ZOMBIE_CLASSES[cls];
    const eff = hero ? getHeroEffectiveStats(hero) : null;
    list.push({
      id: cls,
      callsign: hero?.callsign ?? spec.defaultCallsign,
      hp: eff?.maxHp ?? spec.maxHp,
      maxHp: eff?.maxHp ?? spec.maxHp,
      hunger: Math.round(hero?.hunger ?? 85),
      mood: eff?.mood ?? 'fed',
      alive: true,
      state: 'STAGED',
      slot: idx === 0 ? 'A' : 'B',
    });
    idx++;
  }
  return list;
}

export function buildWorldHeroTrackers(
  phase: MissionPhase,
  zombies: readonly ZombieEntity[],
  alphaPos: THREE.Vector3,
  camera: THREE.Camera
): WorldHeroTrackerHUD[] {
  if (phase !== 'raid' && phase !== 'tactical_pause' && phase !== 'go_cinematic') {
    return [];
  }
  const trackers: WorldHeroTrackerHUD[] = [];
  const probe = new THREE.Vector3();
  for (const z of zombies) {
    if (!z.alive || z.convertedInRaid) continue;
    const spec = ZOMBIE_CLASSES[z.zClass];
    probe.set(z.pos.x, z.pos.y + (z.zClass === 'crawler' ? 0.95 : 2.15), z.pos.z);
    const proj = probe.clone().project(camera);
    const behind = proj.z > 1 || proj.z < -1;
    let sx = (proj.x + 1) * 0.5;
    let sy = (1 - proj.y) * 0.5;
    if (behind) {
      sx = 1 - sx;
      sy = 0.92;
    }
    const offscreen = behind || sx < 0.05 || sx > 0.95 || sy < 0.08 || sy > 0.9;
    sx = THREE.MathUtils.clamp(sx, 0.055, 0.945);
    sy = THREE.MathUtils.clamp(sy, 0.11, 0.87);

    const distM = Math.round(Math.hypot(z.pos.x - alphaPos.x, z.pos.z - alphaPos.z));
    trackers.push({
      id: z.zClass,
      callsign: z.callsign,
      slot: z.goCode === 'B' ? 'B' : 'A',
      color: spec.color,
      state: z.fleeTimer > 0 ? 'FLEE' : z.active ? 'ACTIVE' : 'STAGED',
      hpRatio: Math.max(0, Math.min(1, z.hp / Math.max(1, z.maxHp))),
      distanceM: distM,
      screenX: sx,
      screenY: sy,
      offscreen,
      staged: !z.active,
    });
  }
  return trackers;
}

export function buildBlueprintHeroPins(
  phase: MissionPhase,
  orders: readonly BlueprintOrder[],
  save: SaveState,
  worldToScreen: (pt: THREE.Vector3) => { x: number; y: number }
): BlueprintHeroPinHUD[] {
  if (phase !== 'blueprint') return [];
  const pins: BlueprintHeroPinHUD[] = [];
  const dropProbe = new THREE.Vector3();
  const targetProbe = new THREE.Vector3();
  for (const o of orders) {
    const spec = ZOMBIE_CLASSES[o.zombieClass];
    const hero = save.heroes?.[o.zombieClass];
    dropProbe.set(o.dropPos.x, 0.6, o.dropPos.z);
    targetProbe.set(o.targetPos.x, 0.6, o.targetPos.z);
    const dScr = worldToScreen(dropProbe);
    const tScr = worldToScreen(targetProbe);
    pins.push({
      orderId: o.id,
      zombieClass: o.zombieClass,
      callsign: hero?.callsign ?? spec.defaultCallsign,
      slot: o.goCode === 'B' ? 'B' : 'A',
      color: spec.color,
      dropScreenX: THREE.MathUtils.clamp(dScr.x, 0.04, 0.96),
      dropScreenY: THREE.MathUtils.clamp(dScr.y, 0.1, 0.84),
      targetScreenX: THREE.MathUtils.clamp(tScr.x, 0.04, 0.96),
      targetScreenY: THREE.MathUtils.clamp(tScr.y, 0.1, 0.84),
      targetLabel: o.targetLabel,
    });
  }
  return pins;
}

export interface RadarBuildParams {
  alphaPos: THREE.Vector3;
  playerYaw: number;
  humans: readonly HumanEntity[];
  zombies: readonly ZombieEntity[];
  obstacles: readonly ObstacleRuntime[];
  buildings: readonly BuildingRuntime[];
  outpostCaptured: boolean;
  commandBeaconPos: THREE.Vector3 | null;
  commandBeaconTimer: number;
  coopActive: boolean;
  partnerConnected: boolean;
  partnerPos: THREE.Vector3;
  partnerYaw: number;
  partnerDowned: boolean;
  coopPingPos: THREE.Vector3 | null;
  coopPingTimer: number;
}

export function buildRadarSnapshot(p: RadarBuildParams): RadarSnapshot {
  const range = 28;
  const rangeSq = (range + 4) * (range + 4);
  const px = p.alphaPos.x;
  const pz = p.alphaPos.z;
  const blips: RadarBlip[] = [];

  for (const h of p.humans) {
    if (!h.alive) continue;
    const dx = h.pos.x - px;
    const dz = h.pos.z - pz;
    if (dx * dx + dz * dz > rangeSq) continue;
    const kind: RadarBlip['kind'] =
      h.def.archetype === 'civilian'
        ? 'civilian'
        : h.def.archetype === 'sniper'
          ? 'sniper'
          : h.def.archetype === 'nemesis_dale' || h.def.archetype === 'nemesis_mara'
            ? 'nemesis'
            : 'guard';
    blips.push({
      dx,
      dz,
      kind,
      yaw: h.facingYaw,
      alerted: h.state === 'combat' || h.suspicion >= 0.72,
      suspicious: h.suspicion >= 0.18 || h.state === 'investigate',
    });
  }

  for (const z of p.zombies) {
    if (!z.alive || !z.active) continue;
    const dx = z.pos.x - px;
    const dz = z.pos.z - pz;
    if (dx * dx + dz * dz > rangeSq) continue;
    blips.push({ dx, dz, kind: z.zClass });
  }

  for (const obs of p.obstacles) {
    if (obs.destroyed) continue;
    const dx = obs.def.x - px;
    const dz = obs.def.z - pz;
    if (dx * dx + dz * dz > rangeSq) continue;
    if (obs.def.kind === 'alarm_post' && obs.alarmActive && !p.outpostCaptured) {
      blips.push({ dx, dz, kind: 'alarm' });
    } else if (
      p.outpostCaptured &&
      (obs.def.kind === 'supply_cache' || obs.def.kind === 'armory') &&
      !obs.isOpen
    ) {
      blips.push({ dx, dz, kind: 'cache' });
    }
  }

  if (p.commandBeaconPos && p.commandBeaconTimer > 0) {
    blips.push({
      dx: p.commandBeaconPos.x - px,
      dz: p.commandBeaconPos.z - pz,
      kind: 'beacon',
    });
  }

  if (p.coopActive && p.partnerConnected) {
    blips.push({
      dx: p.partnerPos.x - px,
      dz: p.partnerPos.z - pz,
      kind: 'partner',
      yaw: p.partnerYaw,
      alerted: p.partnerDowned,
    });
  }

  if (p.coopPingPos && p.coopPingTimer > 0) {
    blips.push({
      dx: p.coopPingPos.x - px,
      dz: p.coopPingPos.z - pz,
      kind: 'ping',
    });
  }

  return {
    playerYaw: p.playerYaw,
    playerX: px,
    playerZ: pz,
    range,
    buildings: p.buildings.map((b) => ({
      x: b.def.x,
      z: b.def.z,
      w: b.def.w,
      d: b.def.d,
    })),
    blips,
  };
}
