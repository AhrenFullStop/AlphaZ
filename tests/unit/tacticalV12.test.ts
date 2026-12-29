import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  applyPlayerHit,
  canStartBite,
  computeCoverLean,
  createBiteState,
  createPlayerVitals,
  evaluateAdsHeadLock,
  interruptBiteOnHit,
  startBite,
  tickBite,
} from '../../src/v12/sim/CombatRules';
import { CompanionSim, type CompanionEnv } from '../../src/v12/sim/CompanionAI';
import {
  GuardSim,
  triggerBlackout,
  triggerRally,
  type GuardEnv,
  type GuardTickCallbacks,
} from '../../src/v12/sim/GuardAI';
import {
  computeLightLevel,
  dist2,
  hasLOS,
  type BoxCol,
  type LightSource,
  type RoomBound,
  type WorldBounds,
} from '../../src/v12/sim/NavWorld';

const BOUNDS: WorldBounds = { x0: -40, z0: -30, x1: 40, z1: 70 };

function makeEnv(boxes: BoxCol[] = [], rooms: RoomBound[] = []): GuardEnv {
  return {
    boxes,
    doors: [],
    rooms,
    bounds: BOUNDS,
    mood: 'dawn',
    alarmDisabled: false,
    timeSec: 0,
    allGuards: [],
    bodies: [],
    rng: () => 0.99,
  };
}

describe('ALPHA Z 12.0 Tactical Core', () => {
  it('punishes solo frontal rush into paired guards with rifle-butt & 3-hit lethality', () => {
    const env = makeEnv();
    const g1 = new GuardSim({
      id: 'g1',
      name: 'Gate 1',
      role: 'guard',
      route: [{ x: -2, z: 10 }],
      yawRad: 0,
      zone: 'compound',
    });
    const g2 = new GuardSim({
      id: 'g2',
      name: 'Gate 2',
      role: 'guard',
      route: [{ x: 2, z: 10 }],
      yawRad: 0,
      zone: 'compound',
    });
    g1.state = 'fight';
    g2.state = 'fight';
    env.allGuards = [g1, g2];

    const vitals = createPlayerVitals(3);
    let buttCount = 0;
    const cb: GuardTickCallbacks = {
      onFireAtPlayer: () => {
        applyPlayerHit(vitals, 1);
      },
      onButtPlayer: () => {
        buttCount++;
        applyPlayerHit(vitals, 1, 0.75);
      },
      onFireAtCompanion: () => {},
      onBlindShot: () => {},
      onAlertShout: () => {},
    };

    // Player rushes right into g1 while g2 covers from 3.3m
    const player = { x: -1.0, z: 11.4, eyeY: 1.62, stance: 'stand' as const, speed: 3.5, shine: 1, down: false, inCoverHidden: false };
    let t = 0;
    while (t < 3.0 && !vitals.down) {
      env.timeSec = t;
      g1.update(0.05, player, [], env, cb);
      g2.update(0.05, player, [], env, cb);
      player.down = vitals.down;
      t += 0.05;
    }

    assert.equal(vitals.down, true, 'Solo frontal rush must kill Cole within 3 seconds');
    assert.ok(t <= 2.5, `Expected lethal takedown <= 2.5s, got ${t.toFixed(2)}s`);
    assert.ok(buttCount >= 1, 'Expected at least one close-quarters rifle-butt counter');
  });

  it('interrupts 1.4s committed neck-bite if another guard shoots Cole', () => {
    const gA = new GuardSim({ id: 'gA', name: 'A', role: 'guard', route: [{ x: 0, z: 10 }], yawRad: Math.PI, zone: 'compound' });
    const gB = new GuardSim({ id: 'gB', name: 'B', role: 'guard', route: [{ x: 6, z: 10 }], yawRad: -Math.PI / 2, zone: 'compound' });

    assert.equal(canStartBite({ x: 0, z: 11.4 }, gA, true), true);
    const bite = createBiteState();
    startBite(bite, gA.id);

    // Advance 0.6s (< 1.4s): guard A is NOT dead yet
    const mid = tickBite(bite, 0.6);
    assert.equal(mid.finished, false);
    assert.equal(gA.alive, true);

    // Covering guard B hits Cole -> cancels bite immediately!
    const wasInterrupted = interruptBiteOnHit(bite);
    assert.equal(wasInterrupted, true);
    assert.equal(bite.active, false);
    assert.equal(gA.alive, true);

    // Uninterrupted bite finishes cleanly at 1.4s
    startBite(bite, gA.id);
    const done = tickBite(bite, 1.42);
    assert.equal(done.finished, true);
    assert.equal(done.targetId, gA.id);
  });

  it('rally() physically pulls gate guards off their post coordinates leaving real gaps', () => {
    const env = makeEnv();
    const gGate1 = new GuardSim({ id: 'g1', name: 'Gate W', role: 'guard', route: [{ x: 2, z: 14 }], yawRad: 0, zone: 'compound' });
    const gGate2 = new GuardSim({ id: 'g2', name: 'Gate E', role: 'guard', route: [{ x: 10, z: 14 }], yawRad: 0, zone: 'compound' });
    const gTower = new GuardSim({ id: 't1', name: 'Tower', role: 'tower', route: [{ x: 0, z: -4 }], yawRad: 0, zone: 'compound' });
    env.allGuards = [gGate1, gGate2, gTower];

    const distractionPos = { x: -16, z: 16 };
    const pulled = triggerRally(env.allGuards, distractionPos, 32, 1, env);

    assert.equal(pulled.length, 2, 'Watchtower guard must stay on tower; both ground gate guards must pull');
    assert.equal(gGate1.pulledBySlot, 1);
    assert.equal(gTower.pulledBySlot, 0);

    const cb: GuardTickCallbacks = {
      onFireAtPlayer: () => {},
      onButtPlayer: () => {},
      onFireAtCompanion: () => {},
      onBlindShot: () => {},
      onAlertShout: () => {},
    };
    const hiddenPlayer = { x: 6, z: 40, eyeY: 1.0, stance: 'crouch' as const, speed: 0, shine: 0.2, down: false, inCoverHidden: true };
    for (let i = 0; i < 120; i++) {
      env.timeSec = i * 0.05;
      for (const g of env.allGuards) g.update(0.05, hiddenPlayer, [], env, cb);
    }

    assert.ok(dist2(gGate1, gGate1.postPos) > 8, `Gate guard 1 should be pulled >8m off post, was ${dist2(gGate1, gGate1.postPos).toFixed(2)}m`);
    assert.ok(dist2(gGate2, gGate2.postPos) > 8, `Gate guard 2 should be pulled >8m off post, was ${dist2(gGate2, gGate2.postPos).toFixed(2)}m`);
  });

  it('executes Sync Takedown simultaneously on paired unaware guards with zero alarm', () => {
    const gB = new GuardSim({ id: 'gB', name: 'Target B', role: 'guard', route: [{ x: 8, z: 24 }], yawRad: 0, zone: 'roadblock' });
    const comp = new CompanionSim(1, 'normie', { x: 8, z: 22.1 }, 0);

    let syncKilled = false;
    const cEnv: CompanionEnv = {
      boxes: [],
      doors: [],
      bounds: BOUNDS,
      guards: [gB],
      onRally: () => {
        throw new Error('Sync takedown must not trigger rally alarm');
      },
      onGearTripped: () => {},
      onDoorSmashed: () => {},
      onBlast: () => {},
      onSyncStrike: (_c, g) => {
        syncKilled = !g.alive;
      },
      onCallout: () => {},
    };

    comp.orderTarget({ kind: 'guard', id: gB.id, label: 'Target B', pos: { x: gB.x, z: gB.z }, syncMode: true }, cEnv);
    comp.update(0.05, { x: 0, z: 28 }, 0, true, cEnv);
    assert.equal(comp.job, 'sync_ready', 'Companion should hold in sync_ready behind Guard B');
    assert.equal(comp.syncArmed, true);
    assert.equal(gB.alive, true, 'Companion must WAIT for Cole before striking');

    // Cole fires/bites Guard A -> triggers sync strike!
    const struck = comp.executeSyncStrike(cEnv);
    assert.equal(struck, true);
    assert.equal(syncKilled, true);
    assert.equal(gB.alive, false);
  });

  it('supports Auto Cover-Lean over concrete barrier + crisp Head-Lock ADS auto-fire', () => {
    const barrier: BoxCol = { id: 'b1', x0: -2, x1: 2, z0: 29.6, z1: 30.4, h: 1.15, cover: true };
    const boxes = [barrier];
    const g = new GuardSim({ id: 'g1', name: 'Roadblock', role: 'guard', route: [{ x: 0, z: 22 }], yawRad: 0, zone: 'roadblock' });

    // Crouched behind barrier: guard LOS is BLOCKED
    assert.equal(hasLOS({ x: 0, z: 31.2 }, 1.02, g, 1.58, boxes, []), false);

    // Engaging ADS triggers lean-over lift
    const lean = computeCoverLean({ x: 0, z: 31.2 }, 1.02, Math.PI, 'crouch', true, boxes);
    assert.equal(lean.active, true);
    assert.equal(lean.coverExposed, true);
    assert.ok(lean.offsetY > 0.25, `Expected upward lean over barrier, got ${lean.offsetY}`);

    // Aiming from leaned eye toward guard's head locks & auto-fires scarce round
    const camPos = { x: lean.offsetX, y: 1.02 + lean.offsetY, z: 31.2 + lean.offsetZ };
    const dx = g.headPos.x - camPos.x;
    const dy = g.headPos.y - camPos.y;
    const dz = g.headPos.z - camPos.z;
    const eval1 = evaluateAdsHeadLock({
      adsActive: true,
      ammo: 3,
      fireCooldown: 0,
      maxRange: 40,
      camPos,
      camDir: { x: dx, y: dy, z: dz },
      targets: [{ id: g.id, headX: g.headPos.x, headY: g.headPos.y, headZ: g.headPos.z, alive: true }],
      boxes,
      prevLockId: null,
      prevLockTimer: 0,
      dt: 0.1,
    });
    assert.equal(eval1.result.lockedTargetId, g.id);
    assert.equal(eval1.result.autoFire, false);

    const eval2 = evaluateAdsHeadLock({
      adsActive: true,
      ammo: 3,
      fireCooldown: 0,
      maxRange: 40,
      camPos,
      camDir: { x: dx, y: dy, z: dz },
      targets: [{ id: g.id, headX: g.headPos.x, headY: g.headPos.y, headZ: g.headPos.z, alive: true }],
      boxes,
      prevLockId: eval1.nextLockId,
      prevLockTimer: eval1.nextLockTimer,
      dt: 0.08,
    });
    assert.equal(eval2.result.autoFire, true, 'Head-lock auto-fire must trigger after 0.16s lock');
  });

  it('prevents elevated watchtower guards from seeing through building roofs', () => {
    const barracks: RoomBound = { id: 'barracks', x0: -22, x1: -8, z0: -18, z1: -6, roofY: 3.6 };
    const towerGuardPos = { x: 0, z: -4 };
    const insidePlayerPos = { x: -15, z: -12 };
    assert.equal(hasLOS(towerGuardPos, 6.2, insidePlayerPos, 1.5, [], [barracks]), false);
    assert.equal(hasLOS(towerGuardPos, 6.2, { x: 0, z: 8 }, 1.5, [], [barracks]), true);
  });

  it('drops compound light level and triggers guard blackout panic when mains cut', () => {
    const lamp: LightSource = { x: 0, y: 4.5, z: 0, range: 16, intensity: 3.5, on: true, mains: true };
    const lit = computeLightLevel({ x: 0, z: 2 }, 1.0, [lamp], [], [], 'night');
    lamp.on = false;
    const dark = computeLightLevel({ x: 0, z: 2 }, 1.0, [lamp], [], [], 'night');
    assert.ok(dark < lit * 0.5, `Expected mains cut to drop light level by >50% (${lit.toFixed(2)} -> ${dark.toFixed(2)})`);

    const g = new GuardSim({ id: 'g1', name: 'Yard', role: 'guard', route: [{ x: 0, z: 0 }], yawRad: 0, zone: 'compound' });
    g.state = 'fight';
    const affected = triggerBlackout([g], { x: 0, z: 0 }, 30, 16);
    assert.equal(affected, 1);
    assert.equal(g.blackoutTimer, 16);
    assert.equal(g.state, 'search', 'Blackout breaks active fight lock into panicked search');
  });
});
