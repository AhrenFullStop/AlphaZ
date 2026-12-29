import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRiotShieldBlock,
  findBestCrosshairTarget,
  computeMissPoint,
  HUMAN_HEAD_OFFSET_Y,
} from '../../src/engine/systems/WeaponSystem';
import { resolveActContext } from '../../src/engine/systems/ActContextResolver';
import { WEAPONS } from '../../src/data/weapons';

describe('WeaponSystem — 3D crosshair ballistics & head aim', () => {
  it('locks onto elevated watchtower sniper HEAD when aiming upward', () => {
    const eye = { x: 0, y: 1.6, z: 0 };
    const sniperPos = { x: 0, y: 3.4, z: -15 };
    const headPt = { x: sniperPos.x, y: sniperPos.y + HUMAN_HEAD_OFFSET_Y, z: sniperPos.z };
    const dx = headPt.x - eye.x;
    const dy = headPt.y - eye.y;
    const dz = headPt.z - eye.z;
    const target = findBestCrosshairTarget({
      weaponId: 'pistol',
      isAiming: true,
      eyePos: eye,
      forwardDir: { x: dx, y: dy, z: dz },
      humans: [
        {
          id: 'sniper_1',
          alive: true,
          pos: sniperPos,
          archetype: 'sniper',
          facingYaw: 0,
          hasClearLOS: true,
        },
      ],
      obstacles: [],
    });
    assert.ok(target, 'expected elevated sniper lock');
    assert.equal(target.humanId, 'sniper_1');
    assert.equal(target.isHeadAim, true);
  });

  it('does NOT snap 48° sideways onto off-axis targets', () => {
    const target = findBestCrosshairTarget({
      weaponId: 'pistol',
      isAiming: false,
      eyePos: { x: 0, y: 1.6, z: 0 },
      forwardDir: { x: 0, y: 0, z: -1 },
      humans: [
        {
          id: 'side_guard',
          alive: true,
          pos: { x: 8, y: 0, z: -8 }, // 45° off center
          archetype: 'guard',
          facingYaw: 0,
          hasClearLOS: true,
        },
      ],
      obstacles: [
        {
          id: 'side_propane',
          kind: 'propane',
          pos: { x: 6, y: 0, z: -6 },
          destroyed: false,
          hasClearLOS: true,
        },
      ],
    });
    assert.equal(target, null);
  });

  it('prioritizes HEAD aim over nearby propane barrel', () => {
    const target = findBestCrosshairTarget({
      weaponId: 'pistol',
      isAiming: true,
      eyePos: { x: 0, y: 1.6, z: 0 },
      forwardDir: { x: 0, y: 0, z: -1 },
      humans: [
        {
          id: 'g1',
          alive: true,
          pos: { x: 0, y: 0, z: -10 },
          archetype: 'guard',
          facingYaw: 0,
          hasClearLOS: true,
        },
      ],
      obstacles: [
        {
          id: 'p1',
          kind: 'propane',
          pos: { x: 0.4, y: 0, z: -9.5 },
          destroyed: false,
          hasClearLOS: true,
        },
      ],
    });
    assert.ok(target);
    assert.equal(target.kind, 'human');
    assert.equal(target.isHeadAim, true);
  });

  it('preserves full 3D pitch on missed tracers', () => {
    const miss = computeMissPoint({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1, z: -1 }, 20);
    assert.ok(miss.y > 14, `expected upward tracer y > 14, got ${miss.y}`);
    assert.ok(miss.z < -13, `expected forward tracer z < -13, got ${miss.z}`);
  });

  it('blocks frontal Riot Heavy shots while allowing flank & broken shield hits', () => {
    const heavyPos = { x: 0, y: 0, z: 0 };
    const facingNorth = Math.PI; // sin=0, cos=-1
    assert.equal(evaluateRiotShieldBlock({ x: 0, y: 0, z: -4 }, heavyPos, facingNorth, false, false), true);
    assert.equal(evaluateRiotShieldBlock({ x: 0, y: 0, z: 4 }, heavyPos, facingNorth, false, false), false);
    assert.equal(evaluateRiotShieldBlock({ x: 0, y: 0, z: -4 }, heavyPos, facingNorth, true, false), false);
    assert.equal(evaluateRiotShieldBlock({ x: 0, y: 0, z: -4 }, heavyPos, facingNorth, false, true), false);
  });

  it('exposes fast head-aim auto-fire lock faster than body lock', () => {
    assert.ok(WEAPONS.pistol.headAutoLockSec < WEAPONS.pistol.bodyAutoLockSec);
    assert.ok(WEAPONS.shotgun.headAutoLockSec < WEAPONS.shotgun.bodyAutoLockSec);
  });
});

describe('ActContextResolver — gun fire cannot be hijacked during ADS', () => {
  it('locks ACT to FIRE while ADS even when standing next to C4, gate, ladder, and guard', () => {
    const res = resolveActContext({
      phase: 'raid',
      equippedWeapon: 'pistol',
      ammo: 3,
      isAiming: true,
      isLensActive: false,
      biteUnlocked: true,
      lureUnlocked: true,
      blueprintUnlocked: true,
      plantedC4Count: 2,
      hasBiteLock: true,
      biteIsStealth: true,
      interactKind: 'alarm',
      interactLabel: 'DISABLE ALARM',
    });
    assert.equal(res.kind, 'shoot');
    assert.equal(res.label, 'FIRE');
  });

  it('shows EMPTY while ADS with zero ammo instead of flipping to PLAN ATTACK', () => {
    const res = resolveActContext({
      phase: 'scout',
      equippedWeapon: 'pistol',
      ammo: 0,
      isAiming: true,
      isLensActive: false,
      biteUnlocked: true,
      lureUnlocked: true,
      blueprintUnlocked: true,
      plantedC4Count: 0,
      hasBiteLock: false,
      biteIsStealth: false,
      interactKind: null,
      interactLabel: '',
    });
    assert.equal(res.kind, 'shoot');
    assert.equal(res.label, 'EMPTY');
  });

  it('shows NO AMMO during armed hip-fire when empty rather than PLAN ATTACK', () => {
    const res = resolveActContext({
      phase: 'scout',
      equippedWeapon: 'shotgun',
      ammo: 0,
      isAiming: false,
      isLensActive: false,
      biteUnlocked: true,
      lureUnlocked: true,
      blueprintUnlocked: true,
      plantedC4Count: 0,
      hasBiteLock: false,
      biteIsStealth: false,
      interactKind: null,
      interactLabel: '',
    });
    assert.equal(res.kind, 'shoot');
    assert.equal(res.label, 'NO AMMO');
  });
});
