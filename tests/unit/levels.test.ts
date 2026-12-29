import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_LEVELS } from '../../src/data/levels';

describe('Campaign & Hunt levels integrity', () => {
  it('has unique level IDs and valid map bounds', () => {
    const ids = new Set<string>();
    for (const lvl of ALL_LEVELS) {
      assert.equal(ids.has(lvl.id), false, `duplicate level id: ${lvl.id}`);
      ids.add(lvl.id);
      assert.ok(lvl.mapWidth >= 40 && lvl.mapDepth >= 40, `invalid map size on ${lvl.id}`);
      assert.ok(
        Math.abs(lvl.playerSpawn.x) < lvl.mapWidth / 2 &&
          Math.abs(lvl.playerSpawn.z) < lvl.mapDepth / 2,
        `playerSpawn out of bounds on ${lvl.id}`
      );
    }
  });

  it('keeps patrol waypoints clear of buildings and solid obstacles', () => {
    for (const lvl of ALL_LEVELS) {
      for (const g of lvl.guards) {
        if (g.watchtowerId || g.rooftopBuildingId) continue;
        for (const wp of g.patrol) {
          if (g.interiorOfBuildingId) continue;
          const bHit = lvl.buildings.find(
            (b) => Math.abs(wp.x - b.x) < b.w / 2 + 0.3 && Math.abs(wp.z - b.z) < b.d / 2 + 0.3
          );
          assert.equal(bHit, undefined, `${lvl.id} ${g.id} wp (${wp.x},${wp.z}) inside building ${bHit?.id}`);
          const oHit = lvl.obstacles.find(
            (o) =>
              o.kind !== 'oil_slick' &&
              o.kind !== 'vent' &&
              o.kind !== 'gate' &&
              o.kind !== 'ladder' &&
              Math.abs(wp.x - o.x) < o.w / 2 + 0.35 &&
              Math.abs(wp.z - o.z) < o.d / 2 + 0.35
          );
          assert.equal(oHit, undefined, `${lvl.id} ${g.id} wp (${wp.x},${wp.z}) hits obstacle ${oHit?.id}`);
        }
      }
    }
  });

  it('places oil_slicks within propane chain-ignition radius (<= 4.8m) on all 6 strongholds', () => {
    const strongholds = ALL_LEVELS.filter((l) => /^r[12]_s\d/.test(l.id));
    assert.equal(strongholds.length, 6);
    for (const lvl of strongholds) {
      const oils = lvl.obstacles.filter((o) => o.kind === 'oil_slick');
      const propanes = lvl.obstacles.filter((o) => o.kind === 'propane');
      assert.ok(oils.length >= 1, `${lvl.id} missing oil_slick`);
      assert.ok(lvl.obstacles.some((o) => o.kind === 'feral_cage'), `${lvl.id} missing feral_cage`);
      const minD = Math.min(
        ...oils.flatMap((o) => propanes.map((p) => Math.hypot(o.x - p.x, o.z - p.z)))
      );
      assert.ok(minD <= 4.8, `${lvl.id} oil_slick too far from propane (${minD.toFixed(2)}m)`);
    }
  });
});
