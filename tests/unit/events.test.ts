import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RaidEventBus } from '../../src/engine/events';
import { projectToPerimeterDrop } from '../../src/engine/systems/BlueprintSystem';
import { ENEMY_ARCHETYPES } from '../../src/data/enemies';
import { TAG_COMBOS } from '../../src/data/combos';
import { getLevelById } from '../../src/data/levels';
import { computeBlackoutVisionMult } from '../../src/engine/systems/GuardAISystem';

describe('RaidEventBus & Data Registries', () => {
  it('delivers typed events and supports unsubscribe', () => {
    const bus = new RaidEventBus();
    const received: string[] = [];
    const off = bus.on('blackout', (p) => received.push(p.generatorId));
    bus.emit('blackout', { generatorId: 'gen_1', x: 0, z: 0 });
    off();
    bus.emit('blackout', { generatorId: 'gen_2', x: 1, z: 1 });
    assert.deepEqual(received, ['gen_1']);
  });

  it('defines all 9 enemy archetypes and 4 tag-team combos', () => {
    const expected = ['civilian', 'guard', 'shotgunner', 'sniper', 'pyro', 'heavy', 'officer', 'nemesis_dale', 'nemesis_mara'];
    for (const id of expected) {
      const spec = ENEMY_ARCHETYPES[id as keyof typeof ENEMY_ARCHETYPES];
      assert.ok(spec && spec.hp > 0, `missing archetype ${id}`);
    }
    assert.equal(ENEMY_ARCHETYPES.heavy.hasFrontalShield, true);
    assert.equal(ENEMY_ARCHETYPES.officer.canCallReinforcements, true);
    assert.ok(TAG_COMBOS.cage_chaos.xp > 0);
    assert.ok(TAG_COMBOS.blackout_ambush.xp > 0);
    assert.ok(TAG_COMBOS.wallbreach_flank.xp > 0);
    assert.ok(TAG_COMBOS.bait_blast.xp > 0);
  });

  it('projects interior blueprint taps onto the nearest perimeter drop point', () => {
    const lvl = getLevelById('r1_s2_strip_mall')!;
    const inside = projectToPerimeterDrop(0, 0, lvl);
    assert.equal(inside.wasInside, true);
    const outside = projectToPerimeterDrop(0, lvl.compoundBounds.maxZ + 6, lvl);
    assert.equal(outside.wasInside, false);
  });

  it('reduces outdoor guard vision by 38% during compound blackout', () => {
    assert.equal(computeBlackoutVisionMult(true, false), 0.62);
    assert.equal(computeBlackoutVisionMult(true, true), 1.0);
    assert.equal(computeBlackoutVisionMult(false, false), 1.0);
  });
});
