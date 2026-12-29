import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HUD_LAYOUT, saveStore } from '../../src/state/saveStore';
import { getLevelById } from '../../src/data/levels';

describe('SaveStore — migrations, convoy bonuses & exact 7-control layout', () => {
  it('preserves exact 7 mobile two-thumb HUD slot percentages', () => {
    assert.deepEqual(DEFAULT_HUD_LAYOUT.comp_a, { xPct: 13.8, yPct: 54.7, sizePct: 13.6 });
    assert.deepEqual(DEFAULT_HUD_LAYOUT.comp_b, { xPct: 22.9, yPct: 62.8, sizePct: 12.2 });
    assert.deepEqual(DEFAULT_HUD_LAYOUT.act, { xPct: 71.9, yPct: 67.8, sizePct: 15.8 });
    assert.deepEqual(DEFAULT_HUD_LAYOUT.crouch, { xPct: 66.5, yPct: 90.8, sizePct: 16.1 });
    assert.deepEqual(DEFAULT_HUD_LAYOUT.lens, { xPct: 92.1, yPct: 51.1, sizePct: 13.9 });
    assert.deepEqual(DEFAULT_HUD_LAYOUT.pause, { xPct: 89.0, yPct: 10.0, sizePct: 12.0 });
    assert.deepEqual(DEFAULT_HUD_LAYOUT.minimap, { xPct: 9.0, yPct: 19.0, sizePct: 34.0 });
  });

  it('migrates legacy worldMapNodeId === the_pit safely to haven_base', () => {
    saveStore.setWorldMapNodeId('the_pit');
    const st = saveStore.getState();
    assert.equal(st.worldMapNodeId, 'haven_base');
  });

  it('awards bonusComboXp and rotates activeConvoyLevelId on victory', () => {
    saveStore.rescueHero('normie');
    const before = saveStore.getState();
    const convoyId = before.activeConvoyLevelId ?? 'hunt_overpass';
    const lvl = getLevelById(convoyId);
    assert.ok(lvl, `expected convoy level ${convoyId}`);
    const deployed = { normie: 1, crawler: 0, skittish: 0, brute: 0, kamikaze: 0 };
    const summary = saveStore.applyRaidResult({
      level: lvl,
      deployed,
      surviving: deployed,
      victory: true,
      retreated: false,
      durationSec: 42,
      humansBitten: 1,
      civiliansTurned: 0,
      humansShot: 2,
      crawlersCreatedFromBlast: 0,
      bonusSuppliesLooted: 0,
      spottedDuringScout: false,
      alarmTriggered: false,
      nemesisBitten: false,
      nemesisEscaped: false,
      bonusComboXp: 60,
    });
    assert.equal(summary.victory, true);
    const after = saveStore.getState();
    assert.ok(after.supplies > before.supplies, 'expected supplies reward');
    assert.notEqual(after.activeConvoyLevelId, convoyId, 'expected convoy to rotate');
    assert.ok((after.heroes.normie?.xp ?? 0) >= 60 || (after.heroes.normie?.level ?? 1) > 1);
  });
});
