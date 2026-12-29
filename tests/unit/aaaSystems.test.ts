import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WEATHER_ORDER, WEATHER_PRESETS, getDefaultWeatherForBiome } from '../../src/data/weather';
import { getActiveTerritoryBuffs } from '../../src/data/territory';
import { WEAPONS, WEAPON_LIST, getEffectiveWeaponSpec } from '../../src/data/weapons';
import { getBaseJobBonuses, getMasteryBonuses, getMasteryLevel } from '../../src/data/perks';
import { AlphaReflexSystem } from '../../src/engine/systems/AlphaReflexSystem';
import { saveStore } from '../../src/state/saveStore';
import { getLevelById } from '../../src/data/levels';
import type { StrongholdRecord } from '../../src/types';

const clearedRec = (): StrongholdRecord => ({
  cleared: true,
  bestGrade: 'A',
  soloCleared: false,
  zeroLossCleared: true,
  bestTimeSec: 95,
});

describe('ALPHA Z 11.0 — Weather, Territory, Arsenal, Perks, Reflex & SaveStore', () => {
  it('defines 4 weather presets and maps biomes to sensible defaults', () => {
    assert.equal(WEATHER_ORDER.length, 4);
    for (const id of WEATHER_ORDER) {
      const wp = WEATHER_PRESETS[id];
      assert.ok(wp.fogDensity > 0, `expected positive fogDensity for ${id}`);
      assert.ok(wp.visionMult > 0 && wp.hearingMult > 0);
    }
    assert.equal(getDefaultWeatherForBiome('lumberyard'), 'amber_fog');
    assert.equal(getDefaultWeatherForBiome('strip_mall'), 'neon_rain');
    assert.equal(getDefaultWeatherForBiome('suburban'), 'golden_hour');
    assert.equal(getDefaultWeatherForBiome('detention'), 'blackout_night');
    assert.ok(WEATHER_PRESETS.neon_rain.hearingMult < 0.7, 'rain should dampen footsteps');
    assert.ok(WEATHER_PRESETS.amber_fog.visionMult < 0.8, 'fog should reduce guard vision');
  });

  it('activates Territory Dominoes strictly from cleared strongholds', () => {
    const empty = getActiveTerritoryBuffs({});
    assert.equal(empty.extraFogReveal, false);
    assert.equal(empty.bonusAmmo, 0);
    assert.equal(empty.heavyHpMult, 1.0);
    assert.equal(empty.officerRadioDelaySec, 0);
    assert.equal(empty.towersDimmed, false);
    assert.equal(empty.trucksBlockedAtHq, false);
    assert.equal(empty.activeSpecs.length, 0);

    const all = getActiveTerritoryBuffs({
      r1_s1_oakridge: clearedRec(),
      r1_s2_strip_mall: clearedRec(),
      r1_s3_pinecrest_hoa: clearedRec(),
      r2_s4_substation: clearedRec(),
      r2_s5_freight_yard: clearedRec(),
    });
    assert.equal(all.extraFogReveal, true);
    assert.equal(all.bonusAmmo, 1);
    assert.equal(all.heavyHpMult, 0.8);
    assert.equal(all.officerRadioDelaySec, 3.0);
    assert.equal(all.towersDimmed, true);
    assert.equal(all.trucksBlockedAtHq, true);
    assert.equal(all.activeSpecs.length, 5);
  });

  it('applies Borderlands weapon mods across all 5 firearms', () => {
    assert.equal(WEAPON_LIST.length, 5);
    assert.equal(WEAPONS.syringe.special, 'berserk_dart');
    assert.equal(WEAPONS.crossbow.special, 'harpoon_retrieve');
    assert.equal(WEAPONS.flare.special, 'flare_ignite');

    const modded = getEffectiveWeaponSpec('pistol', {
      optic: 'reflex_lock',
      barrel: 'whisper_can',
      payload: 'emp_rounds',
    });
    assert.ok(modded.headAutoLockSec < WEAPONS.pistol.headAutoLockSec);
    assert.equal(modded.noiseMult, 0.5);
    assert.equal(modded.empPayload, true);

    const breacher = getEffectiveWeaponSpec('pistol', {
      optic: 'thermal_optic',
      barrel: 'breach_choke',
      payload: 'spore_rounds',
    });
    assert.equal(breacher.canBreachWood, true);
    assert.ok(breacher.armorBreakMult > 1.3);
    assert.equal(breacher.thermalActive, true);
    assert.equal(breacher.sporePayload, true);
  });

  it('computes Base Job bonuses only for benched unlocked heroes', () => {
    const st = saveStore.getState();
    saveStore.rescueHero('normie');
    saveStore.rescueHero('skittish');
    saveStore.assignBaseJob('normie', 'scrap_forge');
    saveStore.assignBaseJob('skittish', 'radio_dish');

    const benched = getBaseJobBonuses(saveStore.getState().heroes, []);
    assert.equal(benched.bonusSupplies, 20);
    assert.equal(benched.bonusC4, 1);
    assert.equal(benched.revealAlarms, true);
    assert.equal(benched.assigned.length, 2);

    // If normie is deployed, its scrap_forge job should NOT stack during the raid
    const deployedOne = getBaseJobBonuses(saveStore.getState().heroes, ['normie']);
    assert.equal(deployedOne.bonusSupplies, 0);
    assert.equal(deployedOne.revealAlarms, true);

    // Clean up assignments so test doesn't leak
    saveStore.assignBaseJob('normie', null);
    saveStore.assignBaseJob('skittish', null);
    assert.ok(st);
  });

  it('scales Skyrim Mastery levels and bonuses smoothly', () => {
    const l1 = getMasteryLevel(0);
    assert.equal(l1.level, 1);
    assert.equal(l1.progress, 0);
    const l2 = getMasteryLevel(80);
    assert.equal(l2.level, 2);
    const max = getMasteryLevel(9999);
    assert.equal(max.level, 6);
    assert.equal(max.progress, 1);

    const b = getMasteryBonuses({ predator: 420, marksman: 220, packAlpha: 80 });
    assert.ok(b.stealthMult < 0.9);
    assert.ok(b.headshotMult > 1.15);
    assert.ok(b.heroStatMult > 1.05);
  });

  it('manages AlphaReflexSystem slow-motion gauge and weakpoint targeting', () => {
    const reflex = new AlphaReflexSystem({ startGauge: 50, maxDurationSec: 2.0 });
    assert.equal(reflex.toggle(), true);
    const tick1 = reflex.update(0.2, false);
    assert.equal(tick1.active, true);
    assert.ok(tick1.worldDt < 0.06, 'worldDt should slow sharply in Alpha Reflex');

    const wps = reflex.collectWeakpoints(
      [
        { id: 'off1', alive: true, archetype: 'officer', pos: { x: 0, y: 0, z: 5 }, hasClearLOS: true },
        { id: 'hvy1', alive: true, archetype: 'heavy', shieldBroken: false, pos: { x: 2, y: 0, z: 5 }, hasClearLOS: true },
        { id: 'civ1', alive: true, archetype: 'civilian', pos: { x: -2, y: 0, z: 5 }, hasClearLOS: true },
      ],
      [],
      () => ({ x: 0.5, y: 0.45, inFront: true })
    );
    assert.equal(wps.length, 2, 'civilians should not expose lethal weakpoints');
    assert.equal(wps[0].kind, 'RADIO PACK');
    assert.equal(wps[1].kind, 'KNEECAP');

    for (let i = 0; i < 15; i++) reflex.update(0.1, false); // exhaust gauge under 0.1s dt clamp
    assert.equal(reflex.active, false);
    assert.equal(reflex.toggle(), false, 'cannot re-enable below threshold');
    reflex.charge(30);
    assert.equal(reflex.toggle(), true);
  });

  it('auto-feeds unlocked heroes on raid completion and persists AAA choices', () => {
    saveStore.rescueHero('brute');
    saveStore.starveHero('brute');
    assert.ok(saveStore.getState().heroes.brute.hunger < 100);

    saveStore.setSelectedWeather('amber_fog');
    saveStore.setFactionAlignment('elena_alliance');
    saveStore.captureTrait('night_owl');
    assert.equal(saveStore.equipHeroTrait('brute', 'night_owl'), true);
    saveStore.addSupplies(200);
    saveStore.addMutagen(120);
    assert.equal(saveStore.buyWeaponMod('reflex_lock'), true);
    assert.equal(saveStore.buyPerk('cannibal_clotting'), true);
    assert.equal(saveStore.unlockStrain('cryo'), true);
    assert.equal(saveStore.equipHeroStrain('brute', 'cryo'), true);

    const lvl = getLevelById('r1_s1_oakridge');
    assert.ok(lvl);
    const summary = saveStore.applyRaidResult({
      level: lvl,
      deployed: { normie: 0, crawler: 0, skittish: 0, brute: 1, kamikaze: 0 },
      surviving: { normie: 0, crawler: 0, skittish: 0, brute: 1, kamikaze: 0 },
      victory: true,
      retreated: false,
      durationSec: 64,
      humansBitten: 3,
      civiliansTurned: 0,
      humansShot: 2,
      crawlersCreatedFromBlast: 0,
      bonusSuppliesLooted: 0,
      spottedDuringScout: false,
      alarmTriggered: false,
      nemesisBitten: false,
      nemesisEscaped: false,
      capturedTrait: 'silent_steps',
      discoveredLogId: 'log_oakridge',
      masteryDelta: { predator: 30, marksman: 20, packAlpha: 15 },
    });

    const after = saveStore.getState();
    assert.equal(after.heroes.brute.hunger, 100, 'auto-feed should restore hero hunger to 100');
    assert.equal(after.selectedWeather, 'amber_fog');
    assert.equal(after.factionAlignment, 'elena_alliance');
    assert.equal(after.heroes.brute.equippedTrait, 'night_owl');
    assert.equal(after.heroes.brute.viralStrain, 'cryo');
    assert.ok(after.capturedTraits?.includes('silent_steps'));
    assert.ok(after.discoveredLogs?.includes('log_oakridge'));
    assert.ok((after.mastery?.predator ?? 0) >= 30);
    assert.equal(summary.factionAlignment, 'elena_alliance');
  });
});
